FROM ghcr.io/astral-sh/uv:0.11.26 AS uv

FROM node:22-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src src
COPY frontend/public public
RUN npm run build

FROM python:3.12-slim AS backend
COPY --from=uv /uv /bin/uv
ENV PYTHONUNBUFFERED=1 UV_NO_CACHE=1
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY version.toml /version.toml
COPY backend/app app
COPY backend/alembic alembic
COPY backend/alembic.ini backend/start.sh ./
RUN groupadd --system poker && useradd --system --gid poker poker
USER poker
EXPOSE 8000
CMD ["sh", "start.sh"]

FROM backend AS release
COPY --from=frontend /build/dist /app/frontend
ENV FRONTEND_DIR=/app/frontend
