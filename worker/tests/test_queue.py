"""Integration tests for an empty, isolated PostgreSQL test database."""

import json
import os
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import uuid4

from worker import run

TEST_DATABASE = os.environ.get("JOBTRACK_TEST_DATABASE_URL")


@unittest.skipUnless(TEST_DATABASE, "Requires a disposable PostgreSQL database")
class QueueTests(unittest.TestCase):
    def setUp(self) -> None:
        import psycopg

        self.enterContext(patch.dict(os.environ, BEDROCK_MOCK="1", USAGE_LOG="off"))
        self.db = psycopg.connect(TEST_DATABASE)
        self.addCleanup(self.db.close)  # No commit, including on success.
        if self.scalar("select exists (select from public.jobs)"):
            self.fail("Use an empty test database")
        self.a, self.b = uuid4(), uuid4()
        self.db.execute(
            "insert into auth.users(id) values (%s), (%s)", (self.a, self.b)
        )
        self.db.execute(
            "insert into jobtrack_private.local_analysis_users(user_id) values (%s)",
            (self.a,),
        )
        self.body = "[자격요건]\nAWS, Linux, Kubernetes"
        self.role = "클라우드 엔지니어"

    def scalar(self, sql, args=()):
        return self.db.execute(sql, args).fetchone()[0]

    def account(self, owner) -> None:
        self.db.execute(
            "select set_config('request.jwt.claims', "
            "json_build_object('sub', %s::uuid, 'is_anonymous', false)::text, true)",
            (owner,),
        )

    def queue(self, owner, owned, shared=False):
        self.account(owner)
        self.db.execute(
            "insert into public.profiles(owned_skills) values (%s)", (owned,)
        )
        job = self.scalar(
            "insert into public.jobs(posting_id, company, title, role, text, memo) "
            "values ('same-id','Test','Role',%s,%s,'private') returning id",
            (self.role, self.body),
        )
        self.request(job)
        if shared:
            # Only the trusted source importer can mark an unedited source.
            self.db.execute(
                "update jobtrack_private.requests set shared=true where job_id=%s",
                (job,),
            )
        return job

    def request(self, job, mode="sample"):
        self.scalar(
            "select public.request_analysis(id, updated_at, %s) "
            "from public.jobs where id=%s",
            (mode, job),
        )

    def read(self, job):
        return self.scalar(
            "select public.read_analysis(id, updated_at) from public.jobs where id=%s",
            (job,),
        )

    def process(self):
        return run.process_one(self.db, "sample")

    def test_public_aliases_match_skillpath_and_reuse_extraction(self) -> None:
        from pipeline.aliases import normalize_skill

        path = Path(__file__).resolve().parents[2] / "src/lib/skillAliases.json"
        for name, variants in json.loads(path.read_text(encoding="utf-8")).items():
            for value in [name, *variants]:
                self.assertEqual(normalize_skill(value), name)

        job = self.queue(self.a, ["AWS", "Linux"])
        self.assertEqual(self.process(), "finished")
        original = self.read(job)
        self.assertEqual({c["skill"] for c in original["courses"]}, {"Kubernetes"})
        with patch.object(run, "extract") as extract:
            for alias in ("k8s", "쿠버네티스", "Kubernetes"):
                self.db.execute(
                    "update public.profiles set owned_skills=%s where user_id=%s",
                    (["AWS", "Linux", alias], self.a),
                )
                self.assertEqual(self.process(), "finished")
                result = self.read(job)
                self.assertEqual(result["skills"], original["skills"])
                self.assertEqual(result["recommendation_status"], "empty")
                self.assertEqual(result["courses"], [])
            extract.assert_not_called()

    def test_local_message_matches_browser_limit(self) -> None:
        from ai import extract

        prompt = extract.prompt_of(extract.DEFAULT_PROMPT)
        self.assertEqual(
            prompt.user_message(self.body), f"<posting>\n{self.body}\n</posting>"
        )

        self.body = "한" * (25001 - len(prompt.user_message("")))
        job = self.queue(self.a, [])
        self.request(job, "local")
        gpu = run.LocalLLM("lan", "192.168.1.100", "gpu-test", "test")
        with patch.object(run.LocalLLM, "_post") as post:
            self.assertEqual(run.process_one(self.db, "local", gpu), "failed")
            self.assertEqual(self.read(job)["status"], "failed")
            self.assertIsNone(run.process_one(self.db, "local", gpu))
            post.assert_not_called()
        self.db.execute("update public.jobs set text='AWS' where id=%s", (job,))
        self.assertEqual(self.read(job)["status"], "pending")

    def test_revoked_local_request_is_skipped_without_blocking_sample(self) -> None:
        first = self.queue(self.a, [])
        self.request(first, "local")
        self.db.execute(
            "delete from jobtrack_private.local_analysis_users where user_id=%s",
            (self.a,),
        )
        self.assertFalse(self.scalar("select public.can_use_local_analysis()"))
        second = self.queue(self.b, [])
        gpu = Mock()
        self.assertIsNone(run.process_one(self.db, "local", gpu))
        gpu.extract.assert_not_called()
        self.assertEqual(self.process(), "finished")
        self.assertEqual(self.read(second)["mode"], "sample")
        self.account(self.a)
        self.request(first)
        self.assertEqual(self.process(), "finished")
        self.assertEqual(self.read(first)["mode"], "sample")

    def test_local_gpu_receives_only_the_body_and_reuses_verified_skills(self) -> None:
        job = self.queue(self.a, ["AWS", "Linux"])
        self.request(job, "local")
        gpu = Mock()
        gpu.extract.return_value = [
            {
                "raw": name,
                "normalized": name,
                "type": "required",
                "evidence": "AWS, Linux, Kubernetes",
                "confidence": "high",
            }
            for name in ("Kubernetes", "Docker")
        ]
        self.assertEqual(run.process_one(self.db, "local", gpu), "finished")
        result = self.read(job)
        self.assertEqual([s["normalized"] for s in result["skills"]], ["Kubernetes"])
        self.assertEqual(result["recommendation_status"], "ready")
        self.db.execute(
            "update public.profiles set owned_skills='{Kubernetes}' where user_id=%s",
            (self.a,),
        )
        self.assertEqual(run.process_one(self.db, "local", gpu), "finished")
        self.assertEqual(self.read(job)["recommendation_status"], "empty")
        gpu.extract.assert_called_once_with(self.body)

    def test_local_inference_uses_an_independent_cache_and_lease(self) -> None:
        job = self.queue(self.a, ["AWS"])
        self.assertIsNone(self.scalar("select jobtrack_private.claim('local')"))
        self.assertEqual(self.process(), "finished")
        original = self.read(job)["skills"]
        self.assertTrue(original)

        self.request(job, "local")
        self.assertEqual(self.read(job)["skills"], [])
        for mode in ("sample", "live"):
            self.assertIsNone(self.scalar("select jobtrack_private.claim(%s)", (mode,)))
        work = self.scalar("select jobtrack_private.claim('local')")
        self.assertEqual(work["text"], self.body)
        self.assertIsNone(work["skills"])
        self.assertNotIn("memo", work)
        finish = "select jobtrack_private.finish(%s,%s,'[]','empty','[]')"
        for mode in ("sample", "live"):
            self.assertFalse(self.scalar(finish, (work["lease"], mode)))
        self.assertTrue(self.scalar(finish, (work["lease"], "local")))
        self.assertEqual(self.read(job)["mode"], "local")
        self.assertEqual(self.read(job)["status"], "ready")

        for mode, expected in (("sample", original), ("local", [])):
            self.request(job, mode)
            work = self.scalar("select jobtrack_private.claim(%s)", (mode,))
            self.assertIsNone(work["text"])
            self.assertEqual(work["skills"], expected)

    def test_shared_source_profiles_and_private_copy(self) -> None:
        with patch.object(run, "extract", wraps=run.extract) as extract:
            first = self.queue(self.a, ["AWS", "Linux"], shared=True)
            self.assertTrue(self.process())
            extract.assert_called_once_with(self.body, "same-id")
            result = self.read(first)
            self.assertEqual(result["status"], "ready")
            self.assertEqual(result["recommendation_status"], "ready")
            self.assertTrue(result["courses"])
            self.assertEqual({c["skill"] for c in result["courses"]}, {"Kubernetes"})
            self.assertTrue(all(s["evidence"] in self.body for s in result["skills"]))
            second = self.queue(self.b, ["Kubernetes"], shared=True)
            self.assertTrue(self.process())
            other = self.read(second)
            self.assertEqual(other["skills"], result["skills"])
            self.assertNotEqual(other["courses"], result["courses"])
            self.db.execute(
                "update public.profiles set owned_skills='{}' where user_id=%s",
                (self.b,),
            )
            self.assertEqual(self.read(second)["courses"], [])
            self.assertTrue(self.process())
            self.account(self.a)
            self.assertEqual(result, self.read(first))
            self.db.execute(
                "update public.jobs set memo='changed' where id=%s", (first,)
            )
            self.request(first)
            self.assertFalse(self.process())
            self.assertEqual(extract.call_count, 1)
            self.db.execute(
                "update public.jobs set text='Docker' where id=%s", (first,)
            )
            self.assertEqual(self.read(first)["status"], "pending")
            self.assertTrue(self.process())
            self.assertEqual(extract.call_count, 2)
            self.db.execute(
                "update public.jobs set text=%s where id=%s", (self.body, first)
            )
            self.assertTrue(self.process())
            self.assertEqual(extract.call_count, 3)
            self.db.execute("update public.jobs set text='' where id=%s", (first,))
            self.assertIsNone(self.read(first))
            self.assertFalse(self.process())

    def test_private_results_and_failures(self) -> None:
        first = self.queue(self.a, None)
        with patch.object(run, "extract", side_effect=TimeoutError):
            self.assertTrue(self.process())
        self.assertEqual(self.read(first)["status"], "failed")
        self.request(first)
        self.assertTrue(self.process())
        self.assertEqual(self.read(first)["recommendation_status"], "unconfigured")
        second = self.queue(self.b, [])
        with patch.object(run, "extract", wraps=run.extract) as extract:
            with patch.object(run, "recommend", side_effect=TimeoutError):
                self.assertTrue(self.process())
            self.assertEqual(self.read(second)["recommendation_status"], "failed")
            self.assertEqual(self.read(second)["status"], "ready")
            self.request(second)
            self.assertTrue(self.process())
            self.assertEqual(extract.call_count, 1)
        self.assertEqual(
            self.scalar("select count(*) from jobtrack_private.extractions"), 2
        )
        self.db.execute("delete from public.jobs where id=%s", (second,))
        self.assertEqual(
            self.scalar("select count(*) from jobtrack_private.extractions"), 1
        )

    def test_lease_expiry_and_stale_result_after_edit(self) -> None:
        job = self.queue(self.a, [])
        work = self.scalar("select jobtrack_private.claim('sample')")
        self.assertNotIn("memo", work)
        self.assertFalse(self.process())
        self.db.execute(
            "update jobtrack_private.requests set leased_until=now()-interval '1 hour'"
        )
        newer = self.scalar("select jobtrack_private.claim('sample')")
        self.assertNotEqual(work["lease"], newer["lease"])
        self.db.execute("update public.jobs set text='Linux' where id=%s", (job,))
        for stale in (work, newer):
            self.assertFalse(
                self.scalar(
                    "select jobtrack_private.finish(%s,'sample','[]','empty','[]')",
                    (stale["lease"],),
                )
            )
        self.assertTrue(self.process())
        self.assertEqual([s["normalized"] for s in self.read(job)["skills"]], ["Linux"])

    def test_expired_worker_cannot_publish_or_cross_modes(self) -> None:
        job = self.queue(self.a, ["AWS"])
        self.assertIsNone(self.scalar("select jobtrack_private.claim('live')"))
        work = self.scalar("select jobtrack_private.claim('sample')")
        for mode in ("live", "sample"):
            if mode == "sample":
                self.db.execute(
                    "update jobtrack_private.requests "
                    "set leased_until=now()-interval '1 second'"
                )
            self.assertFalse(
                self.scalar(
                    "select jobtrack_private.finish(%s,%s,'[]','empty','[]')",
                    (work["lease"], mode),
                )
            )
        self.assertTrue(self.process())
        self.db.execute("update public.profiles set owned_skills = '{}'")
        self.assertIsNone(self.scalar("select jobtrack_private.claim('live')"))
        self.assertTrue(self.process())
        self.assertEqual(self.read(job)["mode"], "sample")
        self.scalar(
            "select public.request_analysis(id, updated_at, 'live') "
            "from public.jobs where id=%s",
            (job,),
        )
        self.assertEqual(self.read(job)["status"], "pending")
        self.assertEqual(self.read(job)["skills"], [])
        self.assertFalse(self.process())
        self.assertIsNotNone(self.scalar("select jobtrack_private.claim('live')"))

    def test_refreshes_legacy_recommendations_once_without_gpu_or_cross_account_changes(
        self,
    ):
        from psycopg.types.json import Jsonb

        other = self.queue(self.b, ["AWS", "Linux"])
        self.assertEqual(self.process(), "finished")
        before = self.read(other)
        self.assertTrue(before["courses"])
        job = self.queue(self.a, ["AWS", "Linux", "k8s"])
        self.request(job, "local")
        work = self.scalar("select jobtrack_private.claim('local')")
        # The old worker supplied a plain array of courses.
        self.assertTrue(
            self.scalar(
                "select jobtrack_private.finish(%s,'local',%s,'ready',%s)",
                (work["lease"], Jsonb(before["skills"]), Jsonb(before["courses"])),
            )
        )
        self.db.execute(
            "update public.profiles set owned_skills=owned_skills where user_id=%s",
            (self.a,),
        )
        legacy = self.read(job)
        self.assertTrue(legacy["courses"])
        self.request(job, "local")
        self.assertEqual(self.read(job)["recommendation_status"], "pending")
        self.assertTrue(legacy["recommendations_stale"])
        self.assertEqual(self.read(job)["skills"], legacy["skills"])
        gpu = Mock()
        self.assertEqual(run.process_one(self.db, "local", gpu), "finished")
        updated = self.read(job)
        self.assertFalse(updated["recommendations_stale"])
        self.assertEqual(updated["courses"], [])
        self.assertEqual(updated["recommendation_status"], "empty")
        self.request(job, "local")
        self.assertEqual(self.read(job), updated)
        self.assertIsNone(run.process_one(self.db, "local", gpu))
        gpu.extract.assert_not_called()
        self.account(self.b)
        self.assertEqual(self.read(other), before)

    def test_private_comparison_names_do_not_leak_through_shared_extraction(self):
        owned = ["AWS", "Linux(Ubuntu)", "쿠버네티스"]
        first = self.queue(self.a, owned, shared=True)
        self.assertEqual(self.process(), "finished")
        result = self.read(first)
        self.assertEqual(result["owned_skills"], owned)
        self.assertEqual(result["recommendation_status"], "empty")
        self.assertEqual(
            result.get("canonical_owned_skills"), ["AWS", "Linux", "Kubernetes"]
        )
        second = self.queue(self.b, [], shared=True)
        with patch.object(run, "extract") as extract:
            self.assertEqual(self.process(), "finished")
            extract.assert_not_called()
        other = self.read(second)
        self.assertEqual(other["canonical_owned_skills"], [])
        self.assertEqual(result["skills"], other["skills"])
        self.assertNotIn("owned", json.dumps(other["skills"]))
        self.account(self.a)
        self.db.execute(
            "update public.profiles set owned_skills=null where user_id=%s", (self.a,)
        )
        self.assertIsNone(self.read(first)["canonical_owned_skills"])
        self.assertEqual(self.process(), "finished")
        self.assertIsNone(self.read(first)["canonical_owned_skills"])

    def test_restoring_permission_releases_an_unclaimed_local_request(self):
        job = self.queue(self.a, [])
        self.request(job, "local")
        self.db.execute(
            "delete from jobtrack_private.local_analysis_users where user_id=%s",
            (self.a,),
        )
        gpu = Mock()
        gpu.extract.return_value = []
        self.assertIsNone(run.process_one(self.db, "local", gpu))
        gpu.extract.assert_not_called()
        self.assertEqual(self.read(job)["status"], "pending")
        self.assertIsNone(self.process())
        self.db.execute(
            "insert into jobtrack_private.local_analysis_users(user_id) values (%s)",
            (self.a,),
        )
        self.assertEqual(run.process_one(self.db, "local", gpu), "finished")
        self.assertIsNone(run.process_one(self.db, "local", gpu))
        gpu.extract.assert_called_once_with(self.body)
        self.assertEqual(self.read(job)["mode"], "local")
        self.assertEqual(self.read(job)["status"], "ready")
