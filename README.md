# Prometheus Dashboard

Next.js administration console for a Prometheus AI Server. The Overview shows gateway and model readiness, hardware readings, retained usage and request activity. API Keys manages inference credentials and displays each new secret once.

## Local development

Requires Node.js 22 or newer and a reachable Prometheus gateway with its admin API enabled.

1. Run `npm ci`.
2. Copy `.env.example` to `.env.local` and set the four values below.
3. Run `npm run dev` and open [localhost:3000](http://localhost:3000).
4. Run `npm run typecheck` and `npm run build` to validate changes.

| Variable | Value |
| --- | --- |
| `PROMETHEUS_API_ORIGIN` | Gateway HTTPS origin, such as `https://prometheus.tail01fcae.ts.net`. Loopback HTTP is also supported for local backend integration tests. |
| `PROMETHEUS_ADMIN_KEY` | Existing Prometheus admin-role credential. |
| `DASHBOARD_PASSWORD` | Unique, high-entropy administrator password. |
| `SESSION_SECRET` | Random signing secret of at least 32 bytes. Generate one locally with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. |

Keep all four variables server-side. Changing the session secret invalidates existing sessions. Sessions expire after eight hours. Sign-out clears the session cookie in the current browser.

## Vercel

Import this project as a Next.js application with Fluid compute enabled and Node.js 22 or newer. Set the four variables in the project’s environment settings, then deploy. The runtime making the upstream request must be able to resolve and reach the gateway. A tailnet-only address requires private connectivity from the deployment runtime or an administrator-provisioned HTTPS origin the runtime can reach. Validate the health and telemetry views from the deployed dashboard.

The streaming handler has a 300-second function budget and rotates connections within four minutes. The browser reconnects with backoff, refreshes data after reconnecting and polls every 30 seconds while the stream is unavailable. With SSE connected, hardware samples refresh every 15 seconds and relevant backend events refresh the other views. See [Vercel function durations](https://vercel.com/docs/functions/configuring-functions/duration).

## Integration and verification

- The browser accesses only same-origin routes. Each protected page and proxy request validates the signed session. Login, logout, key creation and key revocation check the request origin.
- The proxy uses a fixed endpoint allowlist, forwards the admin credential from server-side configuration and projects backend responses onto their public dashboard fields. SSE forwards supported event names as refresh signals. The key inventory and key mutations are scoped to inference-role keys.
- Activity search matches the loaded recent results. Status and model filters for completed requests are applied by Prometheus. The key inventory scans backend pages as needed to find matching keys.
- Usage periods are based on UTC hourly or daily buckets. Activity timestamps are displayed in the administrator’s local time. Prometheus controls retention and reports missing readings as unavailable.

For a deployment smoke test, open an unauthenticated session and confirm the dashboard requires sign-in and `GET /api/prometheus/admin/telemetry` returns 401. After signing in, check the telemetry and event connection. Create a disposable inference key, save it from the one-time reveal, open its detail view, then revoke it and confirm its state updates. Inspect the browser’s network panel to verify that the request headers and responses contain no admin credential.

