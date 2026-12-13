import base64, json, logging, time
from datetime import datetime
from zoneinfo import ZoneInfo
from sqlalchemy import select
from ..core.database import Conversation, Message, Attachment, now
from .ollama_service import ModelError
from .router_service import Router, Route, CLOCK
from .search_service import web_search

sse = lambda ev, d: f"event: {ev}\ndata: {json.dumps(d)}\n\n"

STYLE = (
    "\n\n(Answer helpfully and in full: a short paragraph or a few bullet points with useful context, such as what it is, key facts and main uses. "
    "Never answer with just one word or phrase unless asked. For greetings or small talk, reply briefly.)"
)


class ChatService:
    def __init__(self, db, provider):
        self.db, self.provider = db, provider
        self.router = Router(provider)

    async def _history(self, conv_id, exclude):
        rows = (
            await self.db.scalars(
                select(Message)
                .where(Message.conversation_id == conv_id)
                .order_by(Message.created_at)
            )
        ).all()
        out = []
        for m in rows:
            if m.id == exclude:
                continue
            msg = {"role": m.role, "content": m.content}
            if m.attachment_ids:
                atts = (
                    await self.db.scalars(
                        select(Attachment).where(Attachment.id.in_(m.attachment_ids))
                    )
                ).all()
                msg["images"] = [base64.b64encode(open(a.path, "rb").read()).decode() for a in atts]
            out.append(msg)
        return out

    async def _clock(self, now_):
        yield "content", f"It's {now_:%I:%M %p %Z} on {now_:%A, %d %B %Y}."

    async def stream(
        self, conversation_id, model, content, attachment_ids, think=None, tz=None, client_time=None
    ):
        db = self.db
        conv_model, route = model, None
        try:
            if CLOCK.search(content) and len(content.split()) <= 7 and not attachment_ids:
                route = Route(
                    model, kind="clock"
                )  # answered from the device clock, no model involved
            elif model == "auto":
                route = await self.router.decide(content, bool(attachment_ids))
                model = route.model
            if attachment_ids and "vision" not in await self.provider.capabilities(model):
                raise ModelError(f"'{model}' cannot read images. Choose a vision-capable model.")
            conv = await db.get(Conversation, conversation_id) if conversation_id else None
            if conversation_id and not conv:
                raise ModelError("Conversation not found.")
        except Exception as e:
            logging.exception("chat setup failed")
            yield sse("error", {"message": str(e) or "Unexpected error"})
            return
        if not conv:
            conv = Conversation(title=content.strip()[:60] or "New chat", model=conv_model)
            db.add(conv)
            await db.flush()
        db.add(
            Message(
                conversation_id=conv.id,
                role="user",
                content=content,
                attachment_ids=attachment_ids or [],
            )
        )
        reply = Message(conversation_id=conv.id, role="assistant", content="", status="generating")
        db.add(reply)
        await db.commit()
        yield sse("meta", {"conversation_id": conv.id, "message_id": reply.id})
        finished, last = False, time.monotonic()
        try:
            now_ = datetime.now().astimezone()  # fallback: server clock
            try:
                if client_time:
                    now_ = datetime.fromisoformat(client_time)  # browser clock
                if tz:
                    now_ = now_.astimezone(ZoneInfo(tz))
            except Exception:
                pass
            sys = f"Current date and time: {now_:%A, %d %B %Y, %I:%M %p %Z}. Use this when asked about the date or time. Give complete, helpful answers with useful context rather than one-line replies, unless the user asks for brevity."
            results, ctx = [], STYLE
            if route:
                yield sse(
                    "route",
                    {
                        "model": "clock" if route.kind == "clock" else model,
                        "search": route.search,
                        "query": route.query,
                        "off": route.wanted and not route.search and route.kind != "clock",
                    },
                )
                if route.search:
                    results = await web_search(route.query)
                    yield sse(
                        "sources",
                        {
                            "query": route.query,
                            "results": [
                                {"title": r["title"], "url": r["url"], "domain": r["domain"]}
                                for r in results
                            ],
                            "failed": not results,
                        },
                    )
                    if results:
                        ctx += (
                            "\n\n---\nWeb search results:\n"
                            + "\n".join(
                                f"- {r['title']} ({r['domain']}): {r['content']}" for r in results
                            )
                            + "\n---\nUse these results to answer the question above accurately and in full: explain with useful context and attribute facts to the site, "
                            "e.g. 'According to <site>, ...'. Lead with a direct answer only for facts the results confirm; if they disagree or are unclear, say so. "
                            "Do not add facts that are neither in the results nor in your reliable knowledge, and do not use numeric citation markers like [1]."
                        )
            if route and route.kind != "clock" and route.wanted and not results:
                ctx += (
                    "\n\nYou cannot browse the internet for this message (live web search is turned off or returned nothing) and your knowledge may be outdated. "
                    "If the user needs current information (weather, news, prices, scores), say so plainly in one sentence and suggest where to check; do not guess."
                )
            if not (
                route and route.kind == "clock"
            ) and "thinking" not in await self.provider.capabilities(model):
                think = None
            msgs = await self._history(conv.id, reply.id)
            if msgs and msgs[-1]["role"] == "user":
                msgs[-1]["content"] += (
                    ctx  # instructions + search results sit next to the question (small models follow this best)
                )
            src = (
                self._clock(now_)
                if route and route.kind == "clock"
                else self.provider.stream_chat(
                    model, [{"role": "system", "content": sys}] + msgs, think
                )
            )
            async for kind, tok in src:
                if kind == "thinking":
                    yield sse("thinking", {"t": tok})
                    continue
                reply.content += tok
                yield sse("token", {"t": tok})
                if time.monotonic() - last > 0.5:
                    await db.commit()
                    last = time.monotonic()
            reply.status, finished = "complete", True
            yield sse("done", {})
        except Exception as e:
            logging.exception("generation failed")
            reply.status, finished = "error", True
            yield sse("error", {"message": str(e) or "Unexpected error"})
        finally:  # client disconnect / stop -> keep partial text
            if not finished:
                reply.status = "stopped"
            conv.updated_at, conv.model = now(), conv_model
            await db.commit()
