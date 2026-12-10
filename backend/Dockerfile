FROM ghcr.io/astral-sh/uv:0.11.26 AS uv
FROM python:3.12-slim
COPY --from=uv /uv /bin/uv
ENV PYTHONUNBUFFERED=1 UV_NO_CACHE=1
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY app app
COPY alembic alembic
COPY alembic.ini start.sh ./
RUN groupadd --system poker && useradd --system --gid poker poker
USER poker
EXPOSE 8000
CMD ["sh", "start.sh"]
