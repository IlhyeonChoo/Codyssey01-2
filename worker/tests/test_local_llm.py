"""Exercise route selection and extraction without SSH, a GPU or AWS."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from worker.local_llm import LocalLLM


class LocalLLMTests(unittest.TestCase):
    def setUp(self) -> None:
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.path = root / "gpu.toml"
        self.config = (
            'ssh_host = "gpu-test"\nmodel = "local-test:7b"\n'
            'lan_ip = "192.168.1.100"\ntailscale_ip = "100.80.0.2"\n'
        )
        self.path.write_text(self.config)
        self.enterContext(patch.dict(os.environ, JOBTRACK_LLM_CONFIG=str(self.path)))
        os.environ.pop("JOBTRACK_LLM_NETWORK", None)
        self.run = self.enterContext(patch("worker.local_llm.subprocess.run"))
        self.sp = Mock(TEMPERATURE=0, MAX_TOKENS=4096)
        self.sp.prompt_of.return_value = SimpleNamespace(
            SYSTEM="Extract skills", user_message=lambda body: body
        )
        self.enterContext(
            patch.dict(sys.modules, {"ai": SimpleNamespace(extract=self.sp)})
        )

    def test_default_lan_config_switch_and_single_run_override(self) -> None:
        self.assertEqual(LocalLLM.load().address, "192.168.1.100")
        self.path.write_text(self.config + 'network = "tailscale"\n')
        self.assertEqual(LocalLLM.load().address, "100.80.0.2")
        os.environ["JOBTRACK_LLM_NETWORK"] = "lan"
        self.assertEqual(LocalLLM.load().network, "lan")

    def test_invalid_config_never_connects(self) -> None:
        for config in (
            self.config + 'network = "vpn"\n',
            self.config.replace("192.168.1.100", "100.80.0.2"),
            self.config.replace("192.168.1.100", "8.8.8.8"),
            self.config.replace("gpu-test", "-unexpected-option"),
            self.config.replace(":7b", ":7b-cloud"),
        ):
            self.path.write_text(config)
            with self.assertRaises(ValueError):
                LocalLLM.load()
        self.run.assert_not_called()

    def test_failure_never_sends_content_to_another_network(self) -> None:
        self.run.side_effect = subprocess.TimeoutExpired("ssh", 10)
        with self.assertRaises(subprocess.TimeoutExpired):
            LocalLLM.load().extract("private body")
        self.run.assert_called_once()
        self.assertIn("-oHostName=192.168.1.100", self.run.call_args.args[0])

    def test_remote_model_is_rejected_before_sending_the_posting(self) -> None:
        self.run.return_value.stdout = (
            b'{"remote_host":"external","model_info":{"x":1}}'
        )
        with self.assertRaises(ValueError):
            LocalLLM.load().extract("private body")
        self.run.assert_called_once()
        self.assertNotIn(b"private body", self.run.call_args.kwargs["input"])

    def test_validates_the_response_and_only_sends_body_on_stdin(self) -> None:
        os.environ["JOBTRACK_LLM_NETWORK"] = "tailscale"
        result = {
            "message": {"content": '{"skills":[]}'},
            "done": True,
            "done_reason": "stop",
        }
        self.run.side_effect = [
            Mock(stdout=b'{"model_info":{"family":"test"}}'),
            Mock(stdout=json.dumps(result)),
        ]
        self.sp.to_contract.return_value = []
        body = "공고 본문 with 'quotes' and\nnewlines"
        self.assertEqual(LocalLLM.load().extract(body), [])
        for call in self.run.call_args_list:
            command = call.args[0]
            self.assertIn("-oHostName=100.80.0.2", command)
            self.assertIn("-oHostKeyAlias=gpu-test", command)
            self.assertIn("-oStrictHostKeyChecking=yes", command)
            self.assertNotIn(body, " ".join(command))
        payload = json.loads(self.run.call_args.kwargs["input"])
        self.assertEqual(payload["messages"][-1]["content"], body)
        self.assertFalse(payload["stream"])
        self.sp.validate_llm_output.assert_called_once_with({"skills": []})
        self.sp.to_contract.assert_called_once_with([], body)

    def test_incomplete_extraction_is_not_saved_as_empty(self) -> None:
        self.run.side_effect = [
            Mock(stdout=b'{"model_info":{"family":"test"}}'),
            Mock(stdout=b'{"done":true,"done_reason":"length"}'),
        ]
        with self.assertRaises(ValueError):
            LocalLLM.load().extract("AWS")
        self.sp.to_contract.assert_not_called()

    def test_final_message_limit_counts_prompt_and_never_truncates(self) -> None:
        gpu = LocalLLM.load()
        prefix = "extract\n"
        self.sp.prompt_of.return_value.user_message = lambda text: prefix + text
        text = "한" * (25000 - len(prefix))
        self.run.side_effect = [
            Mock(stdout=b'{"model_info":{"family":"test"}}'),
            Mock(
                stdout=json.dumps(
                    {
                        "message": {"content": '{"skills":[]}'},
                        "done": True,
                        "done_reason": "stop",
                    }
                )
            ),
        ]
        gpu.extract(text)
        sent = json.loads(self.run.call_args.kwargs["input"])
        self.assertEqual(sent["messages"][-1]["content"], prefix + text)
        self.run.reset_mock()
        with self.assertRaises(ValueError):
            gpu.extract(text + "한")
        self.run.assert_not_called()
