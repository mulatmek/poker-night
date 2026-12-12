# Deploy Poker Night for free

Run one **Render Free Web Service** for the web app, API, and WebSockets. Store game data in one **Supabase Free project**. The only value you enter in Render is the database connection string. Players share the generated `onrender.com` URL.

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

A pull request merged into `main` triggers the **App version** workflow. It adds one patch increment to the app version in root `version.toml` and commits it to `main`. For example, `1.0.0` becomes `1.0.1`. The backend package version in `backend/pyproject.toml` has its own release schedule.

The version workflow dispatches the **poker-night** checks on `main`. Render watches changes to `version.toml` and deploys after checks pass for the release commit. The checks compare the version returned by the release container with the TOML value. The new container runs Alembic migrations before taking traffic. For a failed version workflow, retry the run or dispatch **App version** with the merged PR number. The workflow checks whether that PR already received a bump before committing again.

Check **GitHub → Actions** for test results and **Render → poker-night → Deploys** for rollout status. After Render shows **Live**, compare `version` and `revision` from `/api/v1/health` with `version.toml` and the GitHub release commit. The home page shows the app version. The health endpoint also reports `backend_version`, which is the version used by OpenAPI. In the Render service settings, **Auto-Deploy** should say **After CI Checks Pass**. [Render automatic deployments](https://render.com/docs/deploys)

## Free-tier limits

Keep both projects on **Free** and leave payment methods unset. Render's no-payment setup sleeps after 15 minutes without traffic. A visit wakes it, which can take about a minute. If the workspace reaches its included quotas, Render can suspend services or builds. Supabase Free includes 500 MB of database storage per project and can pause after a week of inactivity. Resume a paused project in the Supabase dashboard before the next game. [Render free-tier limits](https://render.com/docs/free) · [Supabase pricing](https://supabase.com/pricing)

If a deployment fails, check Render's logs and open `/api/v1/health` on the assigned URL. A database error usually means the Supabase project is paused, the URI is pointing at the wrong pooler, or the database password needs URL encoding. The release image uses one application worker for live updates and keeps the database connection on the server.

## Local development

Use the [README](../README.md) for Docker Compose, native development, or test commands.
