# LifeLogs

Personal app for kanban projects, calendar and scored habits. One domain layer serves two
clients: the REST API (mobile app and widgets) and the MCP server (agents), both in the same
process.

## Layout

```
apps/api            Fastify 5 + Prisma 6 (Postgres 16)
  src/dominio/      business rules and database access (the only place that imports Prisma)
  src/rotas/        REST routes: validate input with Zod, call the domain, reply
  src/mcp/          MCP server (Streamable HTTP) at POST /mcp, calling the domain directly
  src/lib/          env, Prisma client, errors
apps/app            Expo SDK 58 + expo-router (mobile app; web target only for preview)
  src/app/          routes: (abas)/ tabs Hoje, Agenda, Hábitos, Projetos; habito/[id]; ofensiva; ajustes/
  src/componentes/  UI catalog (AnelDoDia, BarraMeta, CalendarioOfensiva, Mascote, ...)
  src/tema/         design tokens (light/dark) and the appearance provider
  src/dados/        view types and the SAMPLE data file (exemplo.ts)
packages/shared     Zod schemas shared by API, MCP and app
```

The MCP endpoint `POST /mcp` is protected by a static secret until OAuth lands: when
`MCP_TOKEN` is set, every request needs `Authorization: Bearer <MCP_TOKEN>` (otherwise `401`
with `WWW-Authenticate: Bearer`). The secret is optional in development, where the API listens
on `127.0.0.1` and the database port is published only on `127.0.0.1`; in production the API
refuses to start without it. `GET /health` is always public.

## Getting started

Requires Node 24 (`.node-version`, `engines: >=24`), pnpm 9 and Docker.

```sh
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up          # Postgres 16 on 127.0.0.1:5433 (container lifelogs-postgres)
pnpm db:migrate     # prisma migrate dev on the dev database (lifelogs)
pnpm dev            # API on http://127.0.0.1:3340, MCP on http://127.0.0.1:3340/mcp
```

## Mobile app (apps/app)

The app does not talk to the API yet: every screen runs on the sample data in
`apps/app/src/dados/exemplo.ts`, and taps (complete, check-in, quick log, undo) live in memory.

```sh
pnpm install                              # from the repo root
pnpm --filter @lifelogs/app web           # web preview on http://localhost:8081
pnpm --filter @lifelogs/app android       # Expo dev server + Android emulator/device
pnpm --filter @lifelogs/app start         # dev server only (scan the QR code with Expo Go)
pnpm --filter @lifelogs/app test          # Jest (jest-expo), no database needed
pnpm --filter @lifelogs/app typecheck
pnpm --filter @lifelogs/app export:web    # static web build in apps/app/dist
```

pnpm works with its default isolated `node_modules`; no `node-linker` change and no custom
`metro.config.js` are needed (Expo SDK 58 configures Metro for monorepos). The app is not part
of `pnpm dev`, which still starts only the API.

## Checks

```sh
pnpm typecheck
pnpm test           # API tests need the database up (see below); app tests do not
pnpm build
```

Tests run against a separate database, `lifelogs_test`, in the same container. Its URL comes
from `TEST_DATABASE_URL` in `apps/api/.env`; the suite refuses to run if the database name does
not end in `_test`. Before the suite, a global setup runs `prisma migrate deploy` on it (which
also creates the database the first time).

## Deploying to Railway

One Railway project with two services: the **Postgres** plugin and the **API**, built from this
repository with Nixpacks. Railway deploys on every push to `main`.

**API service settings**

| Setting | Value |
|---|---|
| Root Directory | empty (the build runs `pnpm install` at the root so `@lifelogs/shared` resolves) |
| Config as code | `/railway.json` (repo root, read automatically) |
| Watch paths (optional) | `apps/api/**`, `packages/shared/**`, `pnpm-lock.yaml` |
| Networking | generate a public domain (needed for `MCP_ALLOWED_HOSTS`) |

`railway.json` (repo root) sets everything else. If Railway does not read it (new services may not
accept config as code), enter the same values in the service settings:

| Setting | Value |
|---|---|
| Builder | Nixpacks |
| Build command | `pnpm install --frozen-lockfile && pnpm --filter @lifelogs/shared build && pnpm --filter @lifelogs/api build` |
| Start command | `NODE_ENV=production pnpm --filter @lifelogs/api start` (runs `prisma migrate deploy`, then the API) |
| Healthcheck path | `/health` (timeout 60 s) |
| Restart policy | On failure, 3 retries |

Toolchain: Nixpacks picks Node 24 from `engines` (`>=24`) and, because `packageManager` is set,
enables corepack, so the build uses exactly pnpm 9.15.9. `NIXPACKS_NODE_VERSION=24` pins the
Node major so a future Nixpacks release cannot move it. Nixpacks also sets
`NPM_CONFIG_PRODUCTION=false`, so dev dependencies (`prisma`, `typescript`) are installed for the
build and for `prisma migrate deploy` at start.

**API service variables**

```sh
NODE_ENV=production
HOST=0.0.0.0                                    # listen on all interfaces, not only loopback
DATABASE_URL=${{Postgres.DATABASE_URL}}         # reference to the Postgres service
MCP_TOKEN=<secret>                              # at least 32 chars: openssl rand -hex 32
MCP_ALLOWED_HOSTS=lifelogs-api.up.railway.app   # the service's public domain(s), comma-separated
NIXPACKS_NODE_VERSION=24
```

- `PORT` is injected by Railway; do not set it.
- `MCP_TOKEN` is a secret: set it only in the Railway dashboard and in the MCP client, never in
  the repository, a chat or a log. To rotate it, change the variable (Railway redeploys) and
  update the clients.
- `MCP_ALLOWED_HOSTS` takes hostnames only (no `https://`, path or port). Add a custom domain to
  the list if you attach one. Requests to `/mcp` with any other `Host` or `Origin` get `403`.
- With `NODE_ENV=production`, the API refuses to start if `MCP_TOKEN` is missing or shorter than
  32 characters, or if `MCP_ALLOWED_HOSTS` is missing. The error names the variable, never its
  value.

**Connecting an MCP client.** Send the secret as a bearer token, for example in Claude Code:

```sh
claude mcp add --transport http lifelogs https://<public-domain>/mcp \
  --header "Authorization: Bearer $LIFELOGS_MCP_TOKEN"
```

Clients that only speak OAuth (such as custom connectors in the Claude apps) cannot use the
static secret; they will work once OAuth replaces it.

**Checking a deploy**

```sh
curl -s https://<public-domain>/health        # {"status":"ok","database":"up"}
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<public-domain>/mcp \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'   # 401 without the secret
```
