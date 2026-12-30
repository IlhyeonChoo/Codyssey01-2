"""Verify service isolation and route changes without a live connection."""

import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock, call, patch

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

    def test_invalid_gpu_reload_waits_and_never_claims_with_stale_config(self):
        db, gpu = Mock(), Mock()
        with (
            patch.object(run.LocalLLM, "load", side_effect=[ValueError, OSError, gpu]),
            patch.object(run, "process_one", side_effect=StopIteration) as process,
            patch.object(run.time, "sleep") as sleep,
            patch("builtins.print"),
            self.assertRaises(StopIteration),
        ):
            run.poll(db, "local", 12)
        self.assertEqual(sleep.call_args_list, [call(12), call(12)])
        process.assert_called_once_with(db, "local", gpu)

    def test_service_reconnects_after_disconnect_and_failed_connection(self):
        first, second = MagicMock(), MagicMock()
        driver = SimpleNamespace(
            connect=Mock(side_effect=[first, ConnectionError, second]),
            OperationalError=ConnectionError,
            InterfaceError=BrokenPipeError,
            Error=ConnectionError,
        )
        api = Mock()
        api.is_mock.return_value = True
        modules = {
            "psycopg": driver,
            "backend": SimpleNamespace(api=api, plan=Mock()),
            "pipeline": SimpleNamespace(aliases=Mock()),
        }
        with (
            patch.dict(sys.modules, modules),
            patch.dict(
                os.environ,
                JOBTRACK_DATABASE_URL="test",
                BEDROCK_MOCK="1",
                SKILLPATH_HOME="0",
            ),
            patch.object(
                sys, "argv", ["run", "--mode", "sample", "--poll-seconds", "12"]
            ),
            patch.object(
                run, "process_one", side_effect=[ConnectionError, StopIteration]
            ) as process,
            patch.object(run.time, "sleep") as sleep,
            patch("builtins.print"),
            self.assertRaises(StopIteration),
        ):
            run.main()
        self.assertEqual(sleep.call_args_list, [call(12), call(12)])
        self.assertEqual(
            process.call_args_list,
            [
                call(first.__enter__.return_value, "sample", None),
                call(second.__enter__.return_value, "sample", None),
            ],
        )
        first.__exit__.assert_called_once()
