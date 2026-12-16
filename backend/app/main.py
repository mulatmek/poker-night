import os
from pathlib import Path

from fastapi import FastAPI, Request, WebSocket
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

from app.api.owner import router as owner_router
from app.api.routes import router
from app.frontend import mount_frontend
from app.realtime import stream
from app.version import BACKEND_VERSION

service_url = os.environ.get("RENDER_EXTERNAL_URL", "").rstrip("/")
default_origins = service_url or "http://localhost:5173,http://127.0.0.1:5173"
origins = [
    origin.strip().rstrip("/")
    for origin in os.environ.get("CORS_ORIGINS", default_origins).split(",")
    if origin.strip()
]
if service_url and service_url not in origins:
    origins.append(service_url)
if "*" in origins:
    raise ValueError("CORS_ORIGINS must contain explicit origins")

app = FastAPI(title="Poker Night", version=BACKEND_VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "If-Match", "Idempotency-Key"],
)
app.include_router(router)
app.include_router(owner_router)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/assets/") and response.status_code in (200, 304):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    else:
        response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(RequestValidationError)
async def invalid_input(_request: Request, _error: RequestValidationError):
    hints = {
        "phone_number": "יש להזין מספר טלפון תקין, כולל קידומת למדינה בעת הצורך.",
        "url": "יש להזין קישור הזמנה תקין ל־chat.whatsapp.com.",
    }
    for issue in _error.errors():
        if issue.get("msg") == "Value error, invalid bit collection":
            return JSONResponse(
                {"detail": "יש להזין קישור לקבוצת איסוף ב־bit ואת שם בעל הקופה."}, status_code=422
            )
        if issue["loc"] and issue["loc"][-1] in hints:
            return JSONResponse({"detail": hints[issue["loc"][-1]]}, status_code=422)
    return JSONResponse({"detail": "חלק מהנתונים חסרים או אינם תקינים."}, status_code=422)


@app.exception_handler(OperationalError)
async def database_unavailable(_request: Request, _error: OperationalError):
    return JSONResponse({"detail": "מסד הנתונים אינו זמין כרגע. נסו שוב."}, status_code=503)


@app.websocket("/api/v1/games/{game_id}/ws")
async def game_socket(websocket: WebSocket, game_id: str):
    await stream(websocket, game_id, origins)


if frontend_dir := os.environ.get("FRONTEND_DIR"):
    mount_frontend(app, Path(frontend_dir), service_url)
