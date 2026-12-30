"""Verify service isolation and route changes without a live connection."""

import os
import unittest
from unittest.mock import Mock, call, patch

from worker import run


class PollTests(unittest.TestCase):
    def test_reload_between_polls_and_only_sleep_on_empty_queue(self):
        db = Mock()
        lan, tailscale = Mock(), Mock()
        with (
            patch.object(run.LocalLLM, "load", side_effect=[lan, tailscale, tailscale]),
            patch.object(
                run, "process_one", side_effect=[None, "finished", StopIteration]
            ) as process,
            patch.object(run.time, "sleep") as sleep,
            patch("builtins.print"),
            self.assertRaises(StopIteration),
        ):
            run.poll(db, "local", 12)
        sleep.assert_called_once_with(12)
        self.assertEqual(
            process.call_args_list,
            [
                call(db, "local", lan),
                call(db, "local", tailscale),
                call(db, "local", tailscale),
            ],
        )

    def test_home_backend_never_claims_sample_work(self):
        db = Mock()
        with patch.dict(os.environ, SKILLPATH_HOME="1"), self.assertRaises(ValueError):
            run.process_one(db, "sample")
        db.execute.assert_not_called()
