import asyncio
import re
from collections import defaultdict
from datetime import datetime

from fastapi import WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from app.api.security import lookup_session
from app.db import Sessions, now

subscribers: dict[str, set[asyncio.Queue[dict]]] = defaultdict(set)


async def publish(game_id: str, event: str, version: int) -> None:
    for queue in subscribers.get(game_id, ()):
        if queue.full():
            queue.get_nowait()
        queue.put_nowait({"event": event, "version": version})


def session_expiry(game_id: str, token: str) -> datetime | None:
    with Sessions() as db:
        session = lookup_session(db, game_id, token)
        return session.expires_at if session else None


async def stream(ws: WebSocket, game_id: str, origins: list[str]) -> None:
    if ws.headers.get("origin") not in origins or not re.fullmatch(r"[A-Za-z0-9_-]{24}", game_id):
        await ws.close(1008)
        return
    await ws.accept()
    queue: asyncio.Queue[dict] = asyncio.Queue(maxsize=16)
    try:
        first = await asyncio.wait_for(ws.receive(), timeout=5)
        if first["type"] == "websocket.disconnect":
            return
        token = first.get("text")
        if token is None:
            await ws.close(4401)
            return
        expires = await run_in_threadpool(session_expiry, game_id, token)
        if expires is None:
            await ws.close(4401)
            return
        subscribers[game_id].add(queue)
        await ws.send_json({"event": "ready"})
        receive = asyncio.create_task(ws.receive())
        update = asyncio.create_task(queue.get())
        try:
            while True:
                done, _ = await asyncio.wait(
                    {receive, update},
                    timeout=max(0, (expires - now()).total_seconds()),
                    return_when=asyncio.FIRST_COMPLETED,
                )
                if receive in done:
                    if receive.result()["type"] != "websocket.disconnect":
                        await ws.close(1008)
                    return
                if not done or expires <= now():
                    await ws.close(4401)
                    return
                message = update.result()
                await ws.send_json(message)
                if message["event"] == "game_deleted":
                    await ws.close(4404)
                    return
                if message["event"] == "viewer_code_reset":
                    await ws.close(1012)
                    return
                update = asyncio.create_task(queue.get())
        finally:
            receive.cancel()
            update.cancel()
    except TimeoutError:
        await ws.close(4401)
    except WebSocketDisconnect:
        return
    finally:
        if game_id in subscribers:
            subscribers[game_id].discard(queue)
            if not subscribers[game_id]:
                del subscribers[game_id]
