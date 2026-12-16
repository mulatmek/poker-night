from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles


def mount_frontend(app: FastAPI, directory: Path, service_url: str) -> None:
    index = directory / "index.html"
    if not index.is_file():
        raise RuntimeError("FRONTEND_DIR must contain the built web app")

    connect_sources = "'self'"
    if service_url:
        origin = urlsplit(service_url)
        socket_scheme = "wss" if origin.scheme == "https" else "ws"
        connect_sources += f" {socket_scheme}://{origin.netloc}"
    headers = {
        "Content-Security-Policy": (
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            f"img-src 'self' data:; connect-src {connect_sources}; "
            "base-uri 'none'; frame-ancestors 'none'; object-src 'none'"
        ),
        "X-Frame-Options": "DENY",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    }

    app.mount("/assets", StaticFiles(directory=directory / "assets"), name="frontend-assets")

    @app.get("/", include_in_schema=False)
    @app.get("/owner", include_in_schema=False)
    @app.get("/owner/", include_in_schema=False)
    @app.get("/game/{game_id}", include_in_schema=False)
    @app.get("/game/{game_id}/settlement", include_in_schema=False)
    def frontend() -> FileResponse:
        return FileResponse(index, headers=headers)

    @app.get("/favicon.svg", include_in_schema=False)
    def favicon() -> FileResponse:
        return FileResponse(directory / "favicon.svg")
