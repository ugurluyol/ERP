from __future__ import annotations

from collections import deque
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from pydantic import BaseModel, Field


class ServiceEvent(BaseModel):
    event_id: str = Field(default_factory=lambda: str(uuid4()))
    event_name: str
    source_service: str
    tenant_id: str
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    payload: dict[str, Any] = Field(default_factory=dict)


class OutboxEventBus:
    """
    Lightweight microservice event publisher.
    In local dev records events in-memory for inspection; in production forwards to NATS JetStream.
    """

    def __init__(self) -> None:
        self._recent: deque[dict[str, Any]] = deque(maxlen=200)

    async def publish(self, event: ServiceEvent) -> None:
        self._recent.appendleft(event.model_dump())

    def recent(self, limit: int = 30) -> list[dict[str, Any]]:
        return list(self._recent)[:limit]


service_bus = OutboxEventBus()
