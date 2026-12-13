import io, uuid
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response, StreamingResponse
from PIL import Image
from pydantic import BaseModel
from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from ..core.config import APP_VERSION, settings
from ..core.database import Attachment, Conversation, Message, get_session, now
from ..services.chat_service import ChatService
from ..services.search_service import fetch_favicon
from ..services.ollama_service import ModelError, OllamaProvider

router = APIRouter(prefix="/api")
provider = OllamaProvider()
conv_dict = lambda c: {
    "id": c.id,
    "title": c.title,
    "model": c.model,
    "created_at": c.created_at,
    "updated_at": c.updated_at,
}


class ChatIn(BaseModel):
    conversation_id: str | None = None
    model: str
    content: str
    attachment_ids: list[str] = []
    think: bool | None = None
    tz: str | None = None
    client_time: str | None = None


class ConvIn(BaseModel):
    title: str | None = None
    model: str | None = None


@router.get("/health")
async def health():
    try:
        await provider.list_models()
        return {
            "status": "ok",
            "ollama": True,
            "search_enabled": settings.search_enabled,
            "version": APP_VERSION,
        }
    except ModelError as e:
        return {
            "status": "degraded",
            "ollama": False,
            "detail": str(e),
            "search_enabled": settings.search_enabled,
            "version": APP_VERSION,
        }


@router.get("/favicon")
async def favicon(domain: str):
    icon = await fetch_favicon(domain)
    if not icon:
        raise HTTPException(404)
    return Response(icon[0], media_type=icon[1], headers={"Cache-Control": "public, max-age=86400"})


@router.get("/models")
async def models():
    try:
        out = []
        for m in await provider.list_models():
            try:
                caps = await provider.capabilities(m["name"])
            except Exception:
                caps = []
            out.append({**m, "vision": "vision" in caps, "thinking": "thinking" in caps})
        return out
    except ModelError as e:
        raise HTTPException(503, str(e))


@router.get("/conversations")
async def list_conversations(db: AsyncSession = Depends(get_session)):
    return [
        conv_dict(c)
        for c in await db.scalars(select(Conversation).order_by(Conversation.updated_at.desc()))
    ]


@router.get("/conversations/search")
async def search(q: str, db: AsyncSession = Depends(get_session)):
    like = f"%{q}%"
    hits = select(Message.conversation_id).where(Message.content.ilike(like))
    rows = await db.scalars(
        select(Conversation)
        .where(or_(Conversation.title.ilike(like), Conversation.id.in_(hits)))
        .order_by(Conversation.updated_at.desc())
    )
    return [conv_dict(c) for c in rows]


@router.post("/conversations", status_code=201)
async def create(body: ConvIn, db: AsyncSession = Depends(get_session)):
    c = Conversation(title=body.title or "New chat", model=body.model or "")
    db.add(c)
    await db.commit()
    return conv_dict(c)


@router.get("/conversations/{cid}")
async def get_one(cid: str, db: AsyncSession = Depends(get_session)):
    c = await db.get(Conversation, cid)
    if not c:
        raise HTTPException(404, "Not found")
    msgs = await db.scalars(
        select(Message).where(Message.conversation_id == cid).order_by(Message.created_at)
    )
    return {
        **conv_dict(c),
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "status": m.status,
                "attachment_ids": m.attachment_ids,
                "created_at": m.created_at,
            }
            for m in msgs
        ],
    }


@router.patch("/conversations/{cid}")
async def patch(cid: str, body: ConvIn, db: AsyncSession = Depends(get_session)):
    c = await db.get(Conversation, cid)
    if not c:
        raise HTTPException(404, "Not found")
    if body.title:
        c.title = body.title
    if body.model:
        c.model = body.model
    c.updated_at = now()
    await db.commit()
    return conv_dict(c)


@router.delete("/conversations/{cid}", status_code=204)
async def delete_one(cid: str, db: AsyncSession = Depends(get_session)):
    await db.execute(delete(Message).where(Message.conversation_id == cid))
    await db.execute(delete(Conversation).where(Conversation.id == cid))
    await db.commit()


@router.post("/chat/stream")
async def chat_stream(body: ChatIn, db: AsyncSession = Depends(get_session)):
    svc = ChatService(db, provider)
    return StreamingResponse(
        svc.stream(
            body.conversation_id,
            body.model,
            body.content,
            body.attachment_ids,
            body.think,
            body.tz,
            body.client_time,
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/attachments/images", status_code=201)
async def upload_image(file: UploadFile = File(...), db: AsyncSession = Depends(get_session)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(400, "Only JPG, PNG and WEBP images are allowed.")
    data = await file.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"Max size is {settings.max_upload_mb} MB.")
    try:
        img = Image.open(io.BytesIO(data))
        img.verify()
        fmt = img.format
    except Exception:
        raise HTTPException(400, "File is not a valid image.")
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    path = str(Path(settings.upload_dir) / f"{uuid.uuid4().hex}{ext}")
    Path(path).write_bytes(data)
    a = Attachment(filename=file.filename, mime=f"image/{fmt.lower()}", size=len(data), path=path)
    db.add(a)
    await db.commit()
    return {"id": a.id, "filename": a.filename, "mime": a.mime, "size": a.size}
