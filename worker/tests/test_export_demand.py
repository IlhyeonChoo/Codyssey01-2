"""Check the aggregate-only allowlist using synthetic input."""

import unittest

from worker.export_demand import export_role


class DemandTests(unittest.TestCase):
    def setUp(self):
        self.role = {
            "job_category": "cloud_engineer",
            "job_title": "클라우드 엔지니어",
            "total_postings": 5,
            "collected": "internal",
            "skills": [
                {"skill": "AWS", "postings": 3, "evidence_samples": ["private"]}
            ],
        }

    def test_copy_only_approved_fields(self):
        self.assertEqual(
            export_role(self.role),
            {
                "code": "cloud_engineer",
                "role": "클라우드 엔지니어",
                "total_postings": 5,
                "skills": [{"skill": "AWS", "postings": 3}],
            },
        )

    def test_reject_bad_count_and_duplicate(self):
        for entry in ({"skill": "SQL", "postings": 9}, {"skill": "aws", "postings": 1}):
            with self.assertRaises(ValueError):
                export_role({**self.role, "skills": self.role["skills"] + [entry]})
