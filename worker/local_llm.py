"""Run SkillPath extraction through the GPU host's loopback Ollama API."""

import json
import os
import re
import subprocess
import tomllib
from dataclasses import dataclass
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path

_NETWORKS = {
    "lan": ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"),
    "tailscale": ("100.64.0.0/10",),
}
_SCHEMA = {
    "type": "object",
    "required": ["skills"],
    "additionalProperties": False,
    "properties": {
        "skills": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["raw", "normalized", "type", "evidence"],
                "additionalProperties": False,
                "properties": {
                    "raw": {"type": "string"},
                    "normalized": {"type": "string"},
                    "type": {"type": "string", "enum": ["required", "preferred"]},
                    "evidence": {"type": "string"},
                },
            },
        }
    },
}


@dataclass(frozen=True)
class LocalLLM:
    network: str
    address: str
    host: str
    model: str

    @classmethod
    def load(cls) -> "LocalLLM":
        """Pick one route explicitly, without falling back to another network."""
        config_dir = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
        path = Path(
            os.environ.get("JOBTRACK_LLM_CONFIG", config_dir / "jobtrack/gpu.toml")
        )
        with path.open("rb") as file:
            config = tomllib.load(file)
        network = os.environ.get("JOBTRACK_LLM_NETWORK", config.get("network", "lan"))
        if not isinstance(network, str) or network not in _NETWORKS:
            raise ValueError("Unknown GPU network")
        ip = IPv4Address(config[f"{network}_ip"])
        if not any(ip in IPv4Network(block) for block in _NETWORKS[network]):
            raise ValueError("GPU address does not match selected network")
        host, model = config["ssh_host"], config["model"]
        if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", host):
            raise ValueError("Invalid SSH host alias")
        if not isinstance(model, str) or not model.strip() or "cloud" in model.lower():
            raise ValueError("A locally installed model is required")
        return cls(network, str(ip), host, model)

    def _post(self, endpoint: str, payload: dict) -> dict:
        """Pass JSON over SSH stdin. No public listener or command-line job text."""
        if endpoint not in ("show", "chat"):
            raise ValueError("Unsupported Ollama endpoint")
        timeout = 10 if endpoint == "show" else 180
        command = [
            "ssh",
            "-T",
            "-oBatchMode=yes",
            "-oConnectTimeout=5",
            "-oStrictHostKeyChecking=yes",
            "-oUpdateHostKeys=no",
            "-oClearAllForwardings=yes",
            "-oForwardAgent=no",
            "-oForwardX11=no",
            # Multiplexing could reuse a session established over the other route.
            "-oControlPath=none",
            f"-oHostName={self.address}",
            f"-oHostKeyAlias={self.host}",
            self.host,
            (
                "curl -q --noproxy '*' --silent --fail "
                f"--max-time {timeout} -H 'Content-Type: application/json' "
                f"--data-binary @- http://127.0.0.1:11434/api/{endpoint}"
            ),
        ]
        result = subprocess.run(
            command,
            input=json.dumps(payload, ensure_ascii=False).encode(),
            capture_output=True,
            timeout=timeout + 10,
            check=True,
        )
        response = json.loads(result.stdout)
        if not isinstance(response, dict) or "error" in response:
            raise ValueError("Invalid Ollama response")
        return response

    def generate(
        self,
        system: str,
        message: str,
        *,
        schema: dict | None = None,
        max_tokens: int = 768,
        temperature: float = 0,
    ) -> str:
        """Run a bounded local task and reject incomplete or cloud responses."""
        if not 1 <= max_tokens <= 4096 or len(message) > 25000:
            raise ValueError("Local task exceeds the supported input or output size")
        info = self._post("show", {"model": self.model})
        if (
            info.get("remote_host")
            or info.get("remote_model")
            or not info.get("model_info")
        ):
            raise ValueError("Ollama requires a local model")
        result = self._post(
            "chat",
            {
                "model": self.model,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": message},
                ],
                **({"format": schema} if schema is not None else {}),
                "options": {
                    "temperature": temperature,
                    "num_predict": max_tokens,
                    "num_ctx": 32768,
                },
                "think": False,
                "stream": False,
                "keep_alive": "2m",
            },
        )
        if not result.get("done") or result.get("done_reason") != "stop":
            raise ValueError("Incomplete model response")
        content = result["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Missing model response")
        return content

    def extract(self, text: str) -> list[dict]:
        """Use the existing SkillPath prompt, validator and evidence contract."""
        from ai import extract

        if not text.strip():
            return []
        prompt = extract.prompt_of(extract.DEFAULT_PROMPT)
        content = self.generate(
            prompt.SYSTEM,
            prompt.user_message(text),
            schema=_SCHEMA,
            max_tokens=extract.MAX_TOKENS,
            temperature=extract.TEMPERATURE,
        )
        payload = json.loads(content)
        if not isinstance(payload, dict):
            raise TypeError("Invalid model output")
        extract.validate_llm_output(payload)
        return extract.to_contract(payload["skills"], text)
