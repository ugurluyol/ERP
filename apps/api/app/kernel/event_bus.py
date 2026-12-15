from __future__ import annotations

import asyncio
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable
from uuid import uuid4

from pydantic import BaseModel, Field


class DomainEvent(BaseModel):
    event_id: str = Field(default_factory=lambda: str(uuid4()))
    event_name: str
    tenant_id: str
    source_module: str
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    payload: dict[str, Any] = Field(default_factory=dict)


EventHandler = Callable[[DomainEvent], Awaitable[None]]


class EventBus:
    """
    Microservice-ready async Event Bus interface.
    Modules communicate exclusively via DomainEvents — never direct Python imports across modules.
    Swap InMemoryEventBus -> NatsEventBus when splitting modules into separate containers.
    """

    def __init__(self) -> None:
        self._subscribers: dict[str, list[EventHandler]] = defaultdict(list)
        self._history: deque[dict[str, Any]] = deque(maxlen=200)
        self._ws_listeners: list[asyncio.Queue[dict[str, Any]]] = []

    def subscribe(self, event_name: str, handler: EventHandler) -> None:
        if handler not in self._subscribers[event_name]:
            self._subscribers[event_name].append(handler)

    def register_ws_queue(self) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=100)
        self._ws_listeners.append(q)
        return q

    def unregister_ws_queue(self, q: asyncio.Queue[dict[str, Any]]) -> None:
        if q in self._ws_listeners:
            self._ws_listeners.remove(q)

    async def publish(self, event: DomainEvent) -> None:
        record = event.model_dump()
        self._history.appendleft(record)

        # Broadcast to live WebSocket subscribers (World Map, Exception Feed, etc.)
        for q in list(self._ws_listeners):
            try:
                q.put_nowait(record)
            except asyncio.QueueFull:
                pass

        handlers = list(self._subscribers.get(event.event_name, [])) + list(
            self._subscribers.get("*", [])
        )
        for handler in handlers:
            try:
                await handler(event)
            except Exception as exc:  # keep bus resilient
                print(f"[EventBus] Handler error for {event.event_name}: {exc}")

    def recent_events(self, limit: int = 50, tenant_id: str | None = None) -> list[dict[str, Any]]:
        items = list(self._history)
        if tenant_id:
            items = [e for e in items if e.get("tenant_id") == tenant_id]
        return items[:limit]


event_bus = EventBus()
