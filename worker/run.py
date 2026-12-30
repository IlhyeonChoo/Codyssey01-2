# /// script
# requires-python = ">=3.11"
# dependencies = ["psycopg[binary]>=3.2,<4"]
# ///
"""Process approved postings in a bounded batch or a polling service."""

import argparse
import os
import subprocess
import sys
import time

if __package__:
    from .local_llm import LocalLLM
    from .skillpath import canonical_owned_skills, extract, recommend, verified_skills
else:
    from local_llm import LocalLLM
    from skillpath import canonical_owned_skills, extract, recommend, verified_skills


def process_one(db, mode: str, gpu: LocalLLM | None = None) -> str | None:
    """Claim and finish in separate transactions, outside of model calls."""
    if (mode == "local") != (gpu is not None):
        raise ValueError("GPU configuration must match the analysis mode")
    if mode != "local" and os.getenv("SKILLPATH_HOME") == "1":
        raise ValueError("The home SkillPath backend is for local analysis only")

    from psycopg.types.json import Jsonb

    work = db.execute("select jobtrack_private.claim(%s)", (mode,)).fetchone()[0]
    if work is None:
        return None
    skills = work["skills"]
    canonical = None
    try:
        if skills is None:
            text = work["text"]
            if gpu:
                skills = verified_skills(text, gpu.extract(text), mode)
            else:
                skills = extract(text, work["posting_id"])
        canonical = canonical_owned_skills(work["owned_skills"])
        status, courses = recommend(work["role"], skills, canonical)
    except Exception as exc:  # noqa: BLE001 - fail only this lease for provider errors.
        # Do not log the posting, the profile, or upstream response payloads.
        step = "extraction" if skills is None else "recommendation"
        print(f"{step} failed ({type(exc).__name__})", file=sys.stderr)
        status, courses = "failed", []

    saved = db.execute(
        "select jobtrack_private.finish(%s, %s, %s, %s, %s)",
        (
            work["lease"],
            mode,
            Jsonb(skills) if skills is not None else None,
            status,
            Jsonb(
                {"version": 1, "courses": courses, "canonical_owned_skills": canonical}
            ),
        ),
    ).fetchone()[0]
    if not saved:
        return "discarded"
    return "failed" if status == "failed" else "finished"


def check_gpu(gpu: LocalLLM) -> int:
    """Run a synthetic extraction and course lookup without connecting to a DB."""
    text = "[자격요건]\nAWS, Linux, Kubernetes 사용 경험이 필요합니다."
    try:
        skills = verified_skills(text, gpu.extract(text), "local")
        status, courses = recommend("클라우드 엔지니어", skills, ["AWS", "Linux"])
        if status != "ready" or not any(c["skill"] == "Kubernetes" for c in courses):
            raise ValueError("Missing test recommendation")
    except (
        OSError,
        subprocess.SubprocessError,
        ValueError,
        TypeError,
        KeyError,
        RuntimeError,
    ) as exc:
        print(f"GPU check failed ({type(exc).__name__})", file=sys.stderr)
        return 1
    print(f"GPU check passed: {gpu.network} / {gpu.model} / {len(courses)} courses")
    return 0


def poll(db, mode: str, interval: int) -> None:
    """Keep one connection open and reload the local route before claiming work."""
    ready = False
    while True:
        try:
            gpu = LocalLLM.load() if mode == "local" else None
        except (KeyError, ValueError, TypeError, OSError):
            print("GPU configuration unavailable; retrying", file=sys.stderr)
            time.sleep(interval)
            continue
        outcome = process_one(db, mode, gpu)
        if not ready:
            print(mode, "queue connected", flush=True)
            ready = True
        if outcome is None:
            time.sleep(interval)
        else:
            print(mode, outcome, flush=True)


def main() -> int:
    """Require an explicit database and a matching SkillPath mode."""
    import psycopg

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("sample", "live", "local"), required=True)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--limit", type=int, default=10)
    action.add_argument(
        "--poll-seconds", type=int, help="Stay connected and wait between empty polls"
    )
    action.add_argument(
        "--check", action="store_true", help="Test local GPU without a database"
    )
    args = parser.parse_args()
    if args.poll_seconds is not None and args.poll_seconds < 1:
        parser.error("--poll-seconds must be positive")
    if args.mode != "local" and os.getenv("SKILLPATH_HOME") == "1":
        parser.error("Use a separate non-home backend for sample and live workers")
    url = os.getenv("JOBTRACK_DATABASE_URL")
    if args.check and args.mode != "local":
        parser.error("--check requires --mode local")
    if not args.check and (not url or args.limit < 1):
        parser.error("Set JOBTRACK_DATABASE_URL and a positive limit")
    offline = args.mode != "live"
    if os.getenv("BEDROCK_MOCK", "1") != ("1" if offline else "0"):
        parser.error("BEDROCK_MOCK must be 1 for sample/local or 0 for live")
    os.environ["USAGE_LOG"] = "off"
    gpu = None
    try:
        from backend import api, plan  # noqa: F401
        from pipeline import aliases  # noqa: F401

        if api.is_mock() != offline:
            parser.error("SkillPath mode mismatch")
        if args.mode == "local":
            from ai.recommend import COURSES_CSV

            if not COURSES_CSV.is_file():
                parser.error("Local analysis requires the SkillPath course catalog")
            if args.poll_seconds is None:
                try:
                    gpu = LocalLLM.load()
                except (KeyError, ValueError, TypeError, OSError):
                    parser.error("Check gpu.toml and JOBTRACK_LLM_NETWORK")
                if args.check:
                    return check_gpu(gpu)
    except ImportError:
        parser.error("Add the SkillPath checkout and its dependencies to PYTHONPATH")
    if args.poll_seconds is not None:
        while True:
            try:
                with psycopg.connect(url, autocommit=True, connect_timeout=10) as db:
                    poll(db, args.mode, args.poll_seconds)
            except (psycopg.OperationalError, psycopg.InterfaceError) as exc:
                # Resume by claiming work again, never replay an uncertain finish.
                print(f"Reconnecting ({type(exc).__name__})", file=sys.stderr)
                time.sleep(args.poll_seconds)

    counts = {"finished": 0, "failed": 0, "discarded": 0}
    try:
        with psycopg.connect(url, autocommit=True, connect_timeout=10) as db:
            for _ in range(args.limit):
                outcome = process_one(db, args.mode, gpu)
                if outcome is None:
                    break
                counts[outcome] += 1
    except psycopg.Error as exc:
        print(f"Database operation failed ({type(exc).__name__})", file=sys.stderr)
        return 1
    print(args.mode, counts)
    return int(counts["failed"] > 0)


if __name__ == "__main__":
    raise SystemExit(main())
