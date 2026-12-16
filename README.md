# Poker Night · ערב פוקר

A private, Hebrew RTL dashboard for tracking buy-ins, cash, player exits, and final settlement for an in-person poker night. A game link and participant code grant read access. The administrator password grants game management access from any device. New games use a four-digit PIN, and passwords already set on existing games still work.

A creator can play in the game or just administer it. A seated administrator who chooses to exit must hand management to another active player. The recipient opens a private, single-use handoff link and sets a new PIN they can use to sign back in. Share the link only with the intended player. The former administrator’s chip value is recorded for final settlement when the handoff succeeds.

New games default to 50 chips for a ₪50 entry. Set the number of chips issued per entry when creating the game. At exit and settlement, enter whole chips. Poker Night converts the counts to shekels and checks the ending count against all purchased chips. If the ratio produces fractional agorot, exit values are estimates and the final amounts distribute rounding so the pot balances exactly. Existing games that were created without a ratio retain shekel inputs. The deployment applies migration `0005` at startup.

## Contacts and WhatsApp

An administrator can add an optional phone number, import selected contacts, and prepare editable WhatsApp messages. Each imported player and initial buy-in needs separate confirmation. Invitations include the viewer code after verification. Final personal messages use the game's settlement, including the cash pool. See the [communication guide](docs/contacts.md).

## Start locally

With Docker and Docker Compose installed, start the app with the following command.

```sh
docker compose up --build
```

Open [the game dashboard](http://localhost:5173). The backend exposes [OpenAPI documentation](http://localhost:8000/docs) and [a health check](http://localhost:8000/api/v1/health). PostgreSQL uses a named Docker volume. Restarting the services preserves games.

For a native setup, start PostgreSQL and create a database called `poker`. With Python 3.12, uv, and Node 22 installed, use two terminals.

```sh
cd backend
uv sync --locked
export DATABASE_URL='postgresql://poker:poker@127.0.0.1:5432/poker'
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

```sh
cd frontend
npm ci
npm run dev
```

## Run checks

Create a separate local PostgreSQL database with a name ending in `_test`. Integration tests clear the Poker Night tables in that test database.

```sh
cd backend
uv run ruff check .
uv run ruff format --check .
uv run mypy app
uv run pytest tests/unit --cov=app.domain --cov-branch --cov-report=term-missing --cov-fail-under=95
TEST_DATABASE_URL='postgresql://poker:poker@127.0.0.1:5432/poker_test' uv run pytest tests/integration
```

Run the browser tests with ports 5173 and 8000 available. Playwright starts both servers and applies migrations. It creates games in the database specified by `DATABASE_URL`, so use a dedicated development or test database.

```sh
cd frontend
npm run lint
npm run typecheck
npm run test:unit
npm run build
npx playwright install chromium
DATABASE_URL='postgresql://poker:poker@127.0.0.1:5432/poker_test' npm run test:e2e
```

Read the [architecture and financial rules](docs/architecture.md) and the [free-tier deployment guide](docs/deployment.md).
