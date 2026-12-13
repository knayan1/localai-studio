import logging, re
from dataclasses import dataclass
from ..core.config import settings
from .ollama_service import ModelError

FRESH = re.compile(
    r"\b(latest|today|tonight|current(ly)?|right now|news|price|score|weather|recent(ly)?|this (week|month|year)|20(2[4-9]|3\d)|who is the (ceo|president|prime minister))\b",
    re.I,
)
CLOCK = re.compile(
    r"\b(what(?:'?s| is)? (?:the |today'?s )?(?:current |exact )?(?:time|date)(?!\s+(?:of|for|on|in)\b|\s+\w*(?:complex|zone|dilat|series|travel|manag|machine|period|signature))|(?:current|exact|today'?s) (?:time|date)|time (?:is it|now|right now)|date (?:today|now)|what day (?:is it|is today)|which day|what (?:year|month) is it|current (?:year|month)|tell me the (?:time|date)|abhi (?:kya )?(?:time|samay)|kitne baje|time kya|aaj (?:ki )?(?:date|tarikh)|aaj (?:kaun sa|kya) din|tarikh kya)",
    re.I,
)
PROMPT = (
    "Classify the user's message. Reply with JSON only: "
    '{"search": true|false, "query": "<short web search query or empty>", "complex": true|false}. '
    "search=true if it needs up-to-date or real-time facts (news, prices, scores, weather, recent releases, current office holders, anything after 2023). "
    "complex=true for coding, maths, multi-step reasoning, analysis or long writing; false for greetings, chit-chat, simple facts, translation, short rewrites.\n"
    "Message: "
)


@dataclass
class Route:
    model: str
    search: bool = False
    query: str = ""
    wanted: bool = False  # question needs fresh info (even if search is disabled)
    kind: str = "llm"  # "clock" = answered from the system clock, no model call


class Router:
    """Picks model (+ optional web search) per message. Model names come from installed models / env, never hardcoded."""

    def __init__(self, provider):
        self.p = provider

    async def decide(self, text: str, has_images: bool) -> Route:
        ms = sorted(await self.p.list_models(), key=lambda m: m["size"] or 0)
        if not ms:
            raise ModelError("No models installed.")
        names = [m["name"] for m in ms]
        fast = settings.fast_model if settings.fast_model in names else names[0]
        strong = settings.reasoning_model if settings.reasoning_model in names else names[-1]
        if has_images:
            vision = settings.vision_model if settings.vision_model in names else ""
            for n in reversed(names):
                if not vision and "vision" in await self.p.capabilities(n):
                    vision = n
            if not vision:
                raise ModelError("No installed model can read images.")
            return Route(vision)
        search, query, complex_ = False, "", False
        try:
            d = await self.p.complete_json(fast, PROMPT + text[:1000])
            search, query, complex_ = (
                bool(d.get("search")),
                str(d.get("query") or ""),
                bool(d.get("complex")),
            )
        except Exception:
            pass  # router failure -> safe defaults
        wanted = search or bool(FRESH.search(text))
        r = Route(
            strong if complex_ else fast,
            wanted and settings.search_enabled,
            query or text[:200],
            wanted=wanted,
        )
        logging.info(
            "route -> %s (search=%s wanted=%s enabled=%s)",
            r.model,
            r.search,
            r.wanted,
            settings.search_enabled,
        )
        return r
