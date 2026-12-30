"""Exercise the SkillPath boundary without importing a team checkout or AWS."""

import sys
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, call, patch

from worker.skillpath import extract, gap_skills, recommend


def skill(name: str, kind: str = "required", confidence: str = "high") -> dict:
    return {
        "normalized": name,
        "type": kind,
        "confidence": confidence,
        "evidence": name,
    }


class SkillPathTests(unittest.TestCase):
    def setUp(self) -> None:
        self.api = Mock()
        self.api.is_mock.return_value = False
        self.plan = Mock()
        self.aliases = Mock()
        self.aliases.normalize_skill.side_effect = lambda name: name
        jobs = {"cloud_engineer": "클라우드 엔지니어", "ai_engineer": "AI 엔지니어"}
        self.enterContext(
            patch.dict(
                sys.modules,
                {
                    "backend": SimpleNamespace(api=self.api, plan=self.plan),
                    "backend.jobs": SimpleNamespace(JOBS=jobs),
                    "pipeline.aliases": self.aliases,
                },
            )
        )
        self.skills = [skill(name) for name in ("AWS", "Linux", "Kubernetes")]

    def test_empty_text_never_calls_extractor(self) -> None:
        self.assertEqual(extract("  \t\n", "p"), [])
        self.api.extract_posting.assert_not_called()

    def test_only_extractor_fields_with_source_evidence_survive(self) -> None:
        text = "AWS, Linux, k8s"
        aliases = {"AWS": "AWS", "k8s": "Kubernetes"}
        self.aliases.normalize_skill.side_effect = aliases.get
        self.api.extract_posting.return_value = {
            "posting_id": "p",
            "skills": [
                {**skill("AWS", "preferred"), "raw": "AWS"},
                {**skill("AWS"), "raw": "AWS", "ncs_unit": "unused"},
                {**skill("k8s"), "raw": "k8s"},
                {**skill("Docker", confidence="uncertain"), "raw": "Docker"},
            ],
        }
        self.assertEqual(
            extract(text, "p"),
            [
                skill("AWS"),
                {**skill("Kubernetes"), "evidence": "k8s"},
            ],
        )
        self.api.extract_posting.assert_called_once_with(text, "p")

    def test_unrecognized_and_uncertain_names_do_not_form_gaps(self) -> None:
        self.aliases.normalize_skill.side_effect = {"리눅스": "Linux"}.get
        self.api.extract_posting.return_value = {
            "posting_id": "p",
            "skills": [
                {**skill("Rust"), "raw": "Rust"},
                {**skill("리눅스", confidence="uncertain"), "raw": "리눅스"},
            ],
        }
        rows = extract("Rust, 리눅스", "p")
        self.assertEqual([row["normalized"] for row in rows], ["Rust", "Linux"])
        self.assertEqual(gap_skills(rows, []), [])

    def test_mock_keyword_substrings_and_preferred_section(self) -> None:
        self.api.is_mock.return_value = True
        self.aliases.find_skills.side_effect = lambda text: [text]
        self.api.extract_posting.return_value = {
            "posting_id": "p",
            "skills": [
                {**skill("Java"), "raw": "Java", "evidence": "JavaScript"},
                {**skill("Linux"), "raw": "Linux", "section": "preference"},
            ],
        }
        self.assertEqual(
            extract("JavaScript\n[우대사항]\nLinux", "p"),
            [skill("Linux", "preferred")],
        )

    def test_failure_and_mismatched_id_are_retryable(self) -> None:
        self.api.extract_posting.side_effect = [
            TimeoutError(),
            {"posting_id": "other", "skills": []},
            {"posting_id": "p", "skills": [{**skill("AWS"), "raw": "AWS"}]},
        ]
        with self.assertRaises(TimeoutError):
            extract("AWS", "p")
        with self.assertRaises(ValueError):
            extract("AWS", "p")
        self.assertEqual(extract("AWS", "p"), [skill("AWS")])

    def test_confirmed_required_first_no_duplicate_or_uncertain_gaps(self) -> None:
        skills = [
            skill("Docker", "preferred"),
            *self.skills,
            skill("kubernetes", "preferred"),
            skill("EKS", confidence="uncertain"),
        ]
        self.assertEqual(
            gap_skills(skills, ["aws", " Linux "]), ["Kubernetes", "Docker"]
        )
        self.assertEqual(gap_skills(self.skills, None), [])

    def test_unconfigured_unsupported_or_complete(self) -> None:
        self.assertEqual(
            recommend("AI 엔지니어", self.skills, None), ("unconfigured", [])
        )
        self.assertEqual(recommend("other", self.skills, []), ("unsupported", []))
        self.assertEqual(recommend("AI 엔지니어", [], []), ("empty", []))
        self.api.get_recommendations.assert_not_called()

    def test_same_posting_has_different_recommendation_inputs(self) -> None:
        self.api.get_recommendations.return_value = []
        self.plan.study_order.return_value = []
        for owned in (["AWS", "Linux"], ["Kubernetes"], []):
            self.assertEqual(
                recommend("클라우드 엔지니어", self.skills, owned), ("empty", [])
            )
        options = {"review": True, "review_evidence": {}}
        self.assertEqual(
            self.api.get_recommendations.call_args_list,
            [
                call("cloud_engineer", ["Kubernetes"], **options),
                call("cloud_engineer", ["AWS", "Linux"], **options),
                call("cloud_engineer", ["AWS", "Linux", "Kubernetes"], **options),
            ],
        )
        self.api.extract_posting.assert_not_called()

    def test_match_reasons_by_skill_and_url_after_prerequisite_ordering(self) -> None:
        def course(name: str) -> dict:
            return {"title": name, "url": f"https://skillbuilder.aws/learn/{name}"}

        records = [
            {
                "gap_skill": name,
                "courses": [
                    {**course(name), "match": "certain", "reason": f"Learn {name}"},
                ],
            }
            for name in ("Kubernetes", "Docker")
        ]
        self.api.get_recommendations.return_value = records
        self.plan.study_order.return_value = [
            {"step": i, "skill": name, "after": [], **course(name)}
            for i, name in enumerate(("Docker", "Kubernetes"), 1)
        ]
        inputs = [skill("Kubernetes"), skill("Docker")]
        self.assertEqual(
            recommend("cloud_engineer", inputs, []),
            (
                "ready",
                [
                    {
                        "step": 1,
                        "skill": "Docker",
                        "reason": "Learn Docker",
                        **course("Docker"),
                    },
                    {
                        "step": 2,
                        "skill": "Kubernetes",
                        "reason": "Learn Kubernetes",
                        **course("Kubernetes"),
                    },
                ],
            ),
        )
        self.plan.study_order.assert_called_once_with(records)

    def test_recommendation_failure_is_not_an_empty_result(self) -> None:
        self.api.get_recommendations.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            recommend("AI 엔지니어", [skill("LLM")], [])

    def test_reject_non_catalog_url(self) -> None:
        self.api.get_recommendations.return_value = []
        self.plan.study_order.return_value = [
            {"url": "https://skillbuilder.aws.invalid"}
        ]
        with self.assertRaises(ValueError):
            recommend("AI 엔지니어", [skill("LLM")], [])

    def test_aliases_do_not_trigger_recommendations(self) -> None:
        aliases = {"k8s": "Kubernetes", "쿠버네티스": "Kubernetes"}
        self.aliases.normalize_skill.side_effect = aliases.get
        self.api.get_recommendations.return_value = []
        self.plan.study_order.return_value = []
        for name in ("Kubernetes", "k8s", "쿠버네티스"):
            recommend("클라우드 엔지니어", self.skills, ["AWS", "Linux", name])
        self.api.get_recommendations.assert_not_called()
        recommend("클라우드 엔지니어", [*self.skills, skill("k8s")], ["AWS", "Linux"])
        self.api.get_recommendations.assert_called_once_with(
            "cloud_engineer", ["Kubernetes"], review=True, review_evidence={}
        )

    def test_comparison_names_and_recommendation_gaps_share_aliases(self) -> None:
        from worker import skillpath

        self.aliases.normalize_skill.side_effect = {
            "Linux(Ubuntu)": "Linux",
            "k8s": "Kubernetes",
            "쿠버네티스": "Kubernetes",
        }.get
        for alias in ("Kubernetes", "k8s", "쿠버네티스"):
            owned = ["AWS", "Linux(Ubuntu)", alias, "JavaScript", " Custom "]
            self.assertEqual(gap_skills(self.skills, owned), [])
            self.assertEqual(
                skillpath.canonical_owned_skills(owned),
                ["AWS", "Linux", "Kubernetes", "JavaScript", "Custom"],
            )
            self.assertEqual(
                gap_skills([skill("Java"), skill("Custom")], owned), ["Java"]
            )
            self.assertEqual(
                recommend("cloud_engineer", self.skills, owned), ("empty", [])
            )
        self.api.get_recommendations.assert_not_called()
        self.assertIsNone(skillpath.canonical_owned_skills(None))
        self.assertEqual(skillpath.canonical_owned_skills([]), [])
