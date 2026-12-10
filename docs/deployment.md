# Free-tier deployment

The documented configuration uses Render for FastAPI, Supabase for PostgreSQL, and Cloudflare Pages for the built frontend. Provider documentation was checked on December 11, 2026. Use free plans and leave payment methods unset.

| Service | Free configuration and limits |
| --- | --- |
| Render | One Free web service, with 750 Free instance hours per workspace each calendar month. The service sleeps after 15 minutes without inbound traffic. Allow roughly a minute for a cold start. Exceeding included quotas can suspend service. [Render free-tier documentation](https://render.com/docs/free) · [No-payment quickstart](https://render.com/docs/your-first-deploy) |
| Supabase | One Free project. The allowance is two Free projects and 500 MB of database storage per project. Low activity over a week can pause a project. Restore it from the Supabase dashboard. [Pricing](https://supabase.com/pricing) · [Project pausing](https://supabase.com/docs/guides/platform/free-project-pausing) · [Billing controls](https://supabase.com/docs/guides/platform/manage-your-subscription) |
| Cloudflare Pages | Free static hosting with a provider-generated `pages.dev` hostname and managed TLS. Pages documents a 500-build monthly allowance for the Free plan. [Pages signup](https://www.cloudflare.com/products/pages/) · [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) |

## 1. Pass CI

Push the repository to GitHub and confirm the `poker-night` check passes for the intended commit. Use the same commit for backend and frontend deployment. The first Render Blueprint deployment can start immediately, so complete this step before connecting it.

## 2. Provision Supabase PostgreSQL

1. Create a Free project in an appropriate nearby region. Set a strong database password and save it privately.
2. In **Connect**, select the **Session pooler** URI on port **5432**. Use this URI from Render for IPv4 compatibility. URL-encode reserved characters in the password.
3. Add `?sslmode=require` to the URI, or `&sslmode=require` if it already has a query string. Store the resulting URL as Render's `DATABASE_URL`. For certificate and hostname verification, use `verify-full` with a trusted CA configured for your connection.
4. Keep the `poker_night` schema out of Supabase's exposed Data API schemas. The application connects through PostgreSQL.

[Supabase connection options](https://supabase.com/docs/guides/database/connecting-to-postgres)

## 3. Deploy the Render backend

Create a Blueprint from the GitHub repository. The provided `render.yaml` selects Free Docker compute. Enter `DATABASE_URL` and enter the full Pages origin for `CORS_ORIGINS`, for example `https://poker-night.pages.dev`. If Pages assigns another hostname, update this value and let Render restart the service. Use exact origins, comma separated when more than one is needed.

The container runs `alembic upgrade head` before binding Render's assigned `PORT`. PostgreSQL serializes concurrent migration attempts via an advisory lock. The health endpoint checks database connectivity. Use one application worker so WebSocket events reach every connection.

Render provides the public HTTPS `onrender.com` hostname and accepts WebSockets over WSS. Frontend requests and WebSocket handshakes both use the same backend host. The socket authenticates with the bearer token in its first message. Keep credentials out of request URLs and infrastructure logs.

[Render Blueprints](https://render.com/docs/blueprint-spec) · [Render WebSockets](https://render.com/docs/websocket)

## 4. Deploy the Cloudflare Pages frontend

After CI passes, build the static frontend with the real Render URL.

```sh
cd frontend
npm ci
VITE_API_URL=https://your-service.onrender.com npm run build
```

Create a Pages project via **Direct Upload** and upload the contents of `frontend/dist`, including `_headers`. Use the assigned `pages.dev` URL. Pages serves the SPA entry point for routes like `/game/…/settlement` when the build has no top-level `404.html`.

The shipped Content Security Policy allows HTTPS and WSS connections to Render hostnames. If you use a different backend host, update `frontend/public/_headers` before rebuilding. Keep database credentials in Render only. `VITE_API_URL` is public build-time configuration.

[Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Pages SPA routing](https://developers.cloudflare.com/pages/configuration/serving-pages/)

## 5. Run the hosted smoke test

Check `/api/v1/health` on the Render URL, then create a disposable game on the Pages URL. Open the invitation in a second browser context, join as a viewer, and confirm a purchase appears without refreshing. Complete the test game, copy its Hebrew summary, refresh both tabs, and delete the test game. Confirm both sessions see the deletion.

| Symptom | Check |
| --- | --- |
| First request takes time | Render can sleep. The application shows a Hebrew loading message. Traffic from open game tabs serves synchronization. There are no external keep-alive jobs. |
| API requests fail in the browser | Match the exact Pages HTTPS origin in `CORS_ORIGINS`, check `VITE_API_URL` in the build, and verify the Pages CSP allows the backend host. |
| Live connection is interrupted | Verify WSS and the exact request origin. The app reconnects with exponential backoff, fetches fresh state on reconnect, and polls while the socket is unavailable. |
| Backend fails during startup | Check Render startup logs for the database pooler host, password encoding, TLS mode, paused project, and migration failures. |
| Database has paused or quotas are exhausted | Restore the Free project or wait for the usage allowance to reset. Export financial data if you need independent retention. Keep the Free tiers selected. |

Docker Compose and native development instructions are in the [README](../README.md).
