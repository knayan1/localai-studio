import json
import httpx
from ..core.config import settings

_caps: dict = {}  # model -> capabilities (in-memory)


class ModelError(Exception):
    pass


class OllamaProvider:
    """ModelProvider implementation. Add other providers with the same 3 methods."""

    base = settings.ollama_base_url

    async def list_models(self):
        try:
            async with httpx.AsyncClient(timeout=5) as c:
                r = await c.get(f"{self.base}/api/tags")
                r.raise_for_status()
        except httpx.HTTPError:
            raise ModelError("Ollama is not reachable. Is it running?")
        return [
            {"name": m["name"], "size": m.get("size"), "details": m.get("details", {})}
            for m in r.json()["models"]
        ]

    async def capabilities(self, model):
        if model in _caps:
            return _caps[model]
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post(f"{self.base}/api/show", json={"model": model})
        if r.status_code == 404:
            raise ModelError(f"Model '{model}' not found. Pull it first.")
        if r.status_code >= 400:
            raise ModelError(f"Ollama returned HTTP {r.status_code} for '{model}'")
        caps = r.json().get("capabilities", [])
        if caps:
            _caps[model] = caps
        return caps

    async def stream_chat(self, model, messages, think=None):
        """Yields ("thinking"|"content", text). `think` is only sent when the model supports it."""
        body = {"model": model, "messages": messages, "stream": True}
        if think is not None:
            body["think"] = think
        try:
            async with httpx.AsyncClient(timeout=None) as c:
                async with c.stream("POST", f"{self.base}/api/chat", json=body) as r:
                    if r.status_code == 404:
                        raise ModelError(f"Model '{model}' not found. Pull it first.")
                    if r.status_code >= 400:
                        body = (await r.aread()).decode(errors="ignore")[:200]
                        raise ModelError(f"Ollama returned HTTP {r.status_code}: {body}")
                    async for (
                        line
                    ) in r.aiter_lines():  # closing this stream stops generation upstream
                        if not line:
                            continue
                        m = json.loads(line).get("message", {})
                        if m.get("thinking"):
                            yield "thinking", m["thinking"]
                        if m.get("content"):
                            yield "content", m["content"]
        except httpx.ConnectError:
            raise ModelError("Ollama is not reachable. Is it running?")

    async def complete_json(self, model, prompt):
        body = {
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            "stream": False,
            "format": "json",
            "options": {"temperature": 0, "num_predict": 80},
        }
        if "thinking" in await self.capabilities(model):
            body["think"] = False
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post(f"{self.base}/api/chat", json=body)
            r.raise_for_status()
        return json.loads(r.json()["message"]["content"])
