import re
from pydantic import field_validator
from pydantic_settings import BaseSettings

APP_VERSION = "0.4.1"

class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://localai:localai@postgres:5432/localai"
    ollama_base_url: str = "http://ollama:11434"
    upload_dir: str = "/data/uploads"
    max_upload_mb: int = 10
    fast_model: str = ""        # empty = smallest installed model
    reasoning_model: str = ""   # empty = largest installed model
    vision_model: str = ""      # empty = first installed model with vision
    search_enabled: bool = False
    searxng_url: str = "http://searxng:8080"

    @field_validator("*", mode="before")
    @classmethod
    def _strip_inline_comments(cls, v):
        return re.split(r"(?:^|\s)#", v, maxsplit=1)[0].strip() if isinstance(v, str) else v

settings = Settings()
