"""Extension seams: EventBus (Kafka) and StateStore (Redis). Defaults are in-process no-ops."""
import json
from ..core.config import settings

class EventBus:
    async def publish(self, topic: str, event: dict): pass

class KafkaEventBus(EventBus):
    def __init__(self): self._p = None
    async def publish(self, topic, event):
        if not self._p:
            from aiokafka import AIOKafkaProducer
            self._p = AIOKafkaProducer(bootstrap_servers=settings.kafka_bootstrap)
            await self._p.start()
        await self._p.send_and_wait(topic, json.dumps(event, default=str).encode())

class StateStore:
    """Key/value with TTL (model-capability cache, cancel flags)."""
    def __init__(self): self._d = {}
    async def get(self, k): return self._d.get(k)
    async def set(self, k, v, ttl=300): self._d[k] = v

class RedisStateStore(StateStore):
    def __init__(self):
        import redis.asyncio as r
        self._r = r.from_url(settings.redis_url)
    async def get(self, k):
        v = await self._r.get(k); return json.loads(v) if v else None
    async def set(self, k, v, ttl=300): await self._r.set(k, json.dumps(v), ex=ttl)

bus = KafkaEventBus() if settings.kafka_enabled else EventBus()
store = RedisStateStore() if settings.redis_enabled else StateStore()
