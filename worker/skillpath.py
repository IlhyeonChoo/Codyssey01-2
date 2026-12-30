"""Adapt a read-only SkillPath checkout on PYTHONPATH to JobTrack's worker."""

from urllib.parse import urlsplit


def _canonical(name: str) -> str:
    from pipeline.aliases import normalize_skill

    return normalize_skill(name.strip()) or name.strip()


def _unique(skills: list[dict]) -> list[dict]:
    """Prefer a confirmed match, then a requirement, preserving encounter order."""
    best = {}
    for skill in skills:
        name = _canonical(skill["normalized"])
        key = name.lower()
        if not key:
            continue
        priority = (skill["confidence"] == "high", skill["type"] == "required")
        if key not in best or priority > best[key][0]:
            best[key] = (priority, {**skill, "normalized": name})
    return [skill for _, skill in best.values()]


def extract(text: str, posting_id: str) -> list[dict]:
    """Extract only from an approved posting body. Let the worker handle failures."""
    if not text.strip():
        return []

    from backend import api

    result = api.extract_posting(text, posting_id)
    if result["posting_id"] != posting_id or not isinstance(result["skills"], list):
        raise ValueError("Invalid SkillPath extraction")
    return verified_skills(
        text, result["skills"], "sample" if api.is_mock() else "live"
    )


def verified_skills(text: str, rows: list[dict], mode: str) -> list[dict]:
    """Keep recommendations grounded in the original posting and skill aliases."""
    from pipeline.aliases import find_skills, normalize_skill

    skills = []
    for row in rows:
        evidence = row["evidence"].strip()
        if not evidence or evidence not in text:
            continue
        name = row["normalized"].strip()
        canonical = normalize_skill(row["raw"]) or normalize_skill(name)
        kind = row["type"]
        if kind not in ("required", "preferred"):
            raise ValueError("Invalid SkillPath requirement type")
        if mode in ("sample", "local"):
            # Avoid substring matches (e.g. Java in JavaScript) and invented aliases.
            if canonical and canonical not in find_skills(evidence):
                continue
            if not canonical and (
                mode == "sample" or not row["raw"] or row["raw"] not in evidence
            ):
                continue
            if row.get("section") == "preference":
                kind = "preferred"
        confirmed = canonical and row["confidence"] == "high"
        skills.append(
            {
                "normalized": canonical or name,
                "type": kind,
                "confidence": "high" if confirmed else "uncertain",
                "evidence": evidence,
            }
        )
    return _unique(skills)


def canonical_owned_skills(owned: list[str] | None) -> list[str] | None:
    """Resolve personal aliases without modifying the profile or shared extraction."""
    if owned is None:
        return None
    return [_canonical(value) for value in owned]


def gap_skills(skills: list[dict], owned_skills: list[str] | None) -> list[str]:
    """Prioritize required gaps within SkillPath's per-call recommendation limit."""
    names = canonical_owned_skills(owned_skills)
    if names is None:
        return []
    owned = {name.lower() for name in names}
    confirmed = [
        row
        for row in _unique(skills)
        if row["confidence"] == "high" and row["normalized"].lower() not in owned
    ]
    confirmed.sort(key=lambda row: row["type"] != "required")
    return [row["normalized"] for row in confirmed]


def recommend(
    role: str,
    skills: list[dict],
    owned_skills: list[str] | None,
) -> tuple[str, list[dict]]:
    """Return only this profile's ordered courses, independent of the extraction."""
    if owned_skills is None:
        return "unconfigured", []

    from backend.jobs import JOBS

    role_key = role.strip().lower()
    category = next(
        (code for code, name in JOBS.items() if role_key in (code, name.lower())), None
    )
    if not category:
        return "unsupported", []
    missing = gap_skills(skills, owned_skills)
    if not missing:
        return "empty", []

    from backend import api, plan

    # Use catalog objectives without inventing market demand or using demo URLs.
    records = api.get_recommendations(
        category, missing, review=True, review_evidence={}
    )
    reasons = {
        (record["gap_skill"], course["url"]): course["reason"]
        for record in records
        for course in record["courses"]
        if course["match"] == "certain" and record["gap_skill"] in missing
    }
    courses = []
    for item in plan.study_order(records):
        url = urlsplit(item["url"])
        if url.scheme != "https" or url.netloc != "skillbuilder.aws":
            raise ValueError("Invalid AWS Skill Builder URL")
        courses.append(
            {
                "step": item["step"],
                "skill": item["skill"],
                "title": item["title"],
                "url": item["url"],
                "reason": reasons[item["skill"], item["url"]],
            }
        )
    return ("ready" if courses else "empty"), courses
