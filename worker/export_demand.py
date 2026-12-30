"""Reduce a reviewed SkillPath snapshot to its public aggregate shape."""

import argparse
import json
from datetime import date
from pathlib import Path


def export_role(source: dict) -> dict:
    """Whitelist fields so evidence, posting IDs and source URLs stay private."""
    total = source["total_postings"]
    if type(total) is not int or total <= 0:
        raise ValueError("Invalid job count")
    names = set()
    rows = []
    for entry in source["skills"]:
        name, count = entry["skill"].strip(), entry["postings"]
        if not name or name.lower() in names:
            raise ValueError("Duplicate or blank skill")
        if type(count) is not int or not 0 <= count <= total:
            raise ValueError("Invalid skill count")
        names.add(name.lower())
        rows.append({"skill": name, "postings": count})
    return {
        "code": source["job_category"],
        "role": source["job_title"],
        "total_postings": total,
        "skills": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="Directory with *.demand.json")
    parser.add_argument("--backup-date", type=date.fromisoformat, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    roles = []
    for code in ("cloud_engineer", "ai_engineer"):
        path = args.snapshot / f"{code}.demand.json"
        role = export_role(json.loads(path.read_text(encoding="utf-8")))
        if role["code"] != code:
            raise ValueError("Unexpected job category")
        roles.append(role)
    data = {
        "source": "skillpath",
        "backup_date": args.backup_date.isoformat(),
        "roles": roles,
    }
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(data, output, ensure_ascii=False, indent=2)
        output.write("\n")


if __name__ == "__main__":
    main()
