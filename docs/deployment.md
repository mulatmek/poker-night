# Deploy Poker Night for free

Run one **Render Free Web Service** for the web app, API, and WebSockets. Store game data in one **Supabase Free project**. Render requires the database connection string. The private owner dashboard has additional settings. Players share the generated `onrender.com` URL.

## 1. Create the database

1. Open Supabase and create a project on the **Free** plan. Save its database password privately.
2. In **Connect**, select **Session pooler** and copy the PostgreSQL URI for port **5432**. This option works from IPv4 networks.
3. Replace the password placeholder in the URI. URL-encode reserved characters in the password. Add `?sslmode=require`, or `&sslmode=require` if the URI already has query parameters. Keep the complete URI private.

[Supabase dashboard](https://supabase.com/dashboard) · [Database connection options](https://supabase.com/docs/guides/database/connecting-to-postgres)

## 2. Deploy the app

1. Push the deployment files and wait for the `poker-night` GitHub check to pass on `main`.
2. In Render, choose **New → Blueprint** and select the repository. The included `render.yaml` defines one Docker web service on the **Free** plan.
3. Set **DATABASE_URL** to the complete Supabase URI and deploy. The web app and API use the same origin. Render supplies the HTTPS address and the container applies database migrations at startup.
4. Open the `onrender.com` URL from Render. Create a disposable game, open the invite in a second browser session, and confirm a new purchase appears there without a refresh.

[Render dashboard](https://dashboard.render.com/) · [Blueprint setup](https://render.com/docs/infrastructure-as-code) · [Render WebSockets](https://render.com/docs/websocket)

## Automatic updates

A pull request merged into `main` triggers **App version** through the resulting push to `main`. The workflow adds one patch increment in root `version.toml` for each merged PR since the last version commit. When merges land close together, one commit can include several increments. The backend package version in `backend/pyproject.toml` has its own release schedule.

**App version** pushes the version commit to `main` together with a tag such as `app-v1.0.2`. It then dispatches **poker-night** checks on that tag, so the checks run against the same commit even if another PR merges. Render watches `version.toml` on `main` and deploys after checks pass for the version commit. The release checks verify the version in the Docker image. The new container runs Alembic migrations before taking traffic. Retry a failed run or dispatch **App version** on `main` to finish publishing without applying the same increment twice.

Check **GitHub → Actions** for test results and **Render → poker-night → Deploys** for rollout status. After Render shows **Live**, compare `version` and `revision` from `/api/v1/health` with `version.toml` and the GitHub release commit. The home page shows the app version. The health endpoint also reports `backend_version`, which is the version used by OpenAPI. In the Render service settings, **Auto-Deploy** should say **After CI Checks Pass**. [Render automatic deployments](https://render.com/docs/deploys)

## Free-tier limits

Keep both projects on **Free** and leave payment methods unset. Render's no-payment setup sleeps after 15 minutes without traffic. A visit wakes it, which can take about a minute. If the workspace reaches its included quotas, Render can suspend services or builds. Supabase Free includes 500 MB of database storage per project and can pause after a week of inactivity. Resume a paused project in the Supabase dashboard before the next game. [Render free-tier limits](https://render.com/docs/free) · [Supabase pricing](https://supabase.com/pricing)

If a deployment fails, check Render's logs and open `/api/v1/health` on the assigned URL. A database error usually means the Supabase project is paused, the URI is pointing at the wrong pooler, or the database password needs URL encoding. The release image uses one application worker for live updates and keeps the database connection on the server.

## Local development

Use the [README](../README.md) for Docker Compose, native development, or test commands.

## Private owner dashboard

The same-origin deployment serves the dashboard at `/owner`. Set
`OWNER_USERNAME` and `OWNER_PASSWORD_HASH` on the backend to enable sign-in.
This is a single operator credential configured by the deployment owner.
Use a unique, randomly generated password and keep it in your password manager.

Generate the Argon2id hash locally from the backend directory. The prompt hides
the password and keeps it out of shell history.

```sh
uv run python -c 'from getpass import getpass; from app.api.security import hash_secret; print(hash_secret(getpass("Owner password: ")))'
```

For Render, add both values under the service's environment settings. For Docker
Compose, use the ignored local `.env` file and put the hash in **single quotes**
so Compose preserves its dollar signs. Set the username to your chosen value.
Keep both settings out of Git. Changing either setting invalidates current owner
sessions, which otherwise expire after one hour.

The dashboard requires HTTPS outside loopback development. It lists game names,
statuses, and dates. Game management still requires that game's administrator
credentials.
