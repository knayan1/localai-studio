import asyncio, ipaddress, logging
from urllib.parse import urlparse
import httpx
from ..core.config import settings

ALLOWED: set[str] = set()  # domains seen in search results; the favicon proxy only serves these
_icons: dict = {}


async def web_search(q: str, n: int = 5):
    """Queries the self-hosted SearXNG container (one result per domain). Returns [] on any failure."""
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get(f"{settings.searxng_url}/search", params={"q": q, "format": "json"})
            r.raise_for_status()
        out, seen = [], set()
        for x in r.json().get("results", []):
            u = x.get("url") or ""
            d = urlparse(u).hostname or ""
            if not d or d in seen:
                continue
            seen.add(d)
            ALLOWED.add(d)
            out.append(
                {
                    "title": x.get("title") or d,
                    "url": u,
                    "domain": d,
                    "content": (x.get("content") or "")[:500],
                }
            )
            if len(out) == n:
                break
        logging.info("web search %r -> %d results", q, len(out))
        return out
    except Exception as e:
        logging.warning("web search failed: %s", e)
        return []


async def _public(host: str) -> bool:
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, 443)
        return all(ipaddress.ip_address(i[4][0]).is_global for i in infos)
    except Exception:
        return False


async def fetch_favicon(domain: str):
    """Server-side favicon fetch (browser never contacts the cited site). Cached; public hosts only."""
    if domain not in ALLOWED:
        return None
    if domain not in _icons:
        icon = None

        async def guard(req):
            if not await _public(req.url.host):
                raise httpx.RequestError("blocked non-public host")

        try:
            async with httpx.AsyncClient(
                timeout=5, follow_redirects=True, max_redirects=3, event_hooks={"request": [guard]}
            ) as c:
                r = await c.get(f"https://{domain}/favicon.ico")
            ct = r.headers.get("content-type", "").split(";")[0]
            if r.status_code == 200 and ct.startswith("image/") and len(r.content) < 100_000:
                icon = (r.content, ct)
        except Exception:
            pass
        _icons[domain] = icon
    return _icons[domain]
