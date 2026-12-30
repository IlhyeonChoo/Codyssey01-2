# /// script
# requires-python = ">=3.11"
# dependencies = ["psycopg>=3.2,<4"]
# ///
"""Copy JobTrack business rows into an empty deployment with mapped identities."""

import os

import psycopg


# Explicit columns keep future fields outside this transfer until reviewed.
TABLES = {
    "jobs": (
        "id, user_id, posting_id, company, title, industry, role, career, region, "
        "posted_at, text, url, deadline, is_starred, skills, stage, memo, "
        "created_at, updated_at"
    ),
    "interests": "id, user_id, role, field, active, enabled_at",
    "profiles": "user_id, owned_skills",
}


def transfer(source: str, target: str) -> dict[str, int]:
    """Stream a read-only snapshot. Commit the target last, after all FK checks."""
    if not source.strip() or not target.strip():
        raise SystemExit("Set both JobTrack database URLs before transferring.")
    counts = {}
    with psycopg.connect(target) as dst, psycopg.connect(source) as src:
        src.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        for db in (src, dst):
            # Fail instead of silently transferring a subset under RLS.
            db.execute("SET LOCAL row_security = off")
            db.execute("SET LOCAL DateStyle = 'ISO, YMD'")
            db.execute("SET LOCAL TIME ZONE 'UTC'")
            db.execute("SET LOCAL client_encoding = 'UTF8'")

        # Keep the schema's owner foreign keys active during COPY FROM.
        if dst.execute("SHOW session_replication_role").fetchone() != ("origin",):
            raise SystemExit("Target must enforce foreign keys.")
        dst.execute(
            "LOCK TABLE public.jobs, public.interests, public.profiles "
            "IN SHARE ROW EXCLUSIVE MODE NOWAIT"
        )
        for table in TABLES:
            if dst.execute(f"SELECT 1 FROM public.{table} LIMIT 1").fetchone():
                raise SystemExit("Target business tables must be empty.")

        with src.cursor() as reader, dst.cursor() as writer:
            for table, columns in TABLES.items():
                command = f"COPY public.{table} ({columns})"
                with (
                    reader.copy(f"{command} TO STDOUT") as rows,
                    writer.copy(f"{command} FROM STDIN") as sink,
                ):
                    for block in rows:
                        sink.write(block)
                if reader.rowcount < 0 or reader.rowcount != writer.rowcount:
                    raise SystemExit("Row count mismatch. Transfer cancelled.")
                counts[table] = writer.rowcount
    return counts


if __name__ == "__main__":
    try:
        result = transfer(
            os.getenv("JOBTRACK_SOURCE_DATABASE_URL", ""),
            os.getenv("JOBTRACK_TARGET_DATABASE_URL", ""),
        )
    except psycopg.errors.ForeignKeyViolation:
        raise SystemExit("Map owner UUIDs in target auth.users first.") from None
    except (psycopg.Error, ValueError):
        # COPY errors can include credentials, owner identifiers, or private text.
        raise SystemExit("Check database access, schema, and target locks.") from None
    for name, count in result.items():
        print(name, count)
