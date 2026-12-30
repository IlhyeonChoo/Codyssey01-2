# /// script
# requires-python = ">=3.11"
# dependencies = ["psycopg[binary]>=3.2,<4"]
# ///
"""Process a bounded batch of approved postings from PostgreSQL."""

import argparse
import os
import sys

if __package__:
    from .skillpath import extract, recommend
else:
    from skillpath import extract, recommend


def process_one(db, mode: str) -> str | None:
    """Claim and finish in separate transactions, outside of model calls."""
    from psycopg.types.json import Jsonb

    work = db.execute("select jobtrack_private.claim(%s)", (mode,)).fetchone()[0]
    if work is None:
        return None
    skills = work["skills"]
    try:
        if skills is None:
            skills = extract(work["text"], work["posting_id"])
        status, courses = recommend(work["role"], skills, work["owned_skills"])
    except Exception as exc:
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
            Jsonb(courses),
        ),
    ).fetchone()[0]
    if not saved:
        return "discarded"
    return "failed" if status == "failed" else "finished"


def main() -> int:
    """Require an explicit database and a matching SkillPath mode."""
    import psycopg

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("sample", "live"), required=True)
    parser.add_argument("--limit", type=int, default=10)
    args = parser.parse_args()
    url = os.getenv("JOBTRACK_DATABASE_URL")
    if not url or args.limit < 1:
        parser.error("Set JOBTRACK_DATABASE_URL and a positive limit")
    if (args.mode == "live" and os.getenv("BEDROCK_MOCK") != "0") or (
        args.mode == "sample" and os.getenv("BEDROCK_MOCK", "1") != "1"
    ):
        parser.error("BEDROCK_MOCK must be 1 for sample or 0 for live")
    os.environ["USAGE_LOG"] = "off"
    try:
        from backend import api, plan  # noqa: F401
        from pipeline import aliases  # noqa: F401

        if api.is_mock() != (args.mode == "sample"):
            parser.error("SkillPath mode mismatch")
    except ImportError:
        parser.error("Add the SkillPath checkout and its dependencies to PYTHONPATH")
    counts = {"finished": 0, "failed": 0, "discarded": 0}
    try:
        with psycopg.connect(url, autocommit=True, connect_timeout=10) as db:
            for _ in range(args.limit):
                outcome = process_one(db, args.mode)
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
