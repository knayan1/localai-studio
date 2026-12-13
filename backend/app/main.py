import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from .api.routes import router
from .core.database import Base, engine

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)  # TODO: replace with Alembic migrations
    yield


app = FastAPI(title="LocalAI Studio", lifespan=lifespan)
app.include_router(router)
