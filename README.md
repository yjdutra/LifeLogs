# LifeLogs

**A small calendar and habit tracker that leaves the hard thinking to AI agents.**

<p align="center">
  <img src="docs/readme/cover.webp" alt="LifeLogs screens: Habits, Today and a habit streak in dark mode" width="100%">
</p>

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24-5FA04E?logo=nodedotjs&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-SDK_58-000020?logo=expo&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-6E56CF)

LifeLogs keeps a calendar, scored habits and a Duolingo-style streak, and shows you the day. It
does not try to plan your week, write summaries or nag you. AI agents do that, through an MCP
server that reaches the same domain rules as the app.

---

## Contents

- [What it is](#what-it-is)
- [Screenshots](#screenshots)
- [Features](#features)
- [Architecture](#architecture)
- [Technical highlights](#technical-highlights)
- [Monorepo layout](#monorepo-layout)
- [Getting started](#getting-started)
- [Deploying](#deploying)
- [Status and roadmap](#status-and-roadmap)
- [License](#license)

## What it is

LifeLogs is small on purpose. It is a personal app with a **single account**. It stores what
you plan and what you did, scores it, and makes the day easy to read. It has no chat, no notes
and no built-in AI.

The heavy lifting happens elsewhere. Any MCP client (Claude Code, an agent framework, your own
script) can read the agenda, create a week of events, log a habit or ask how a streak is going.
Agents call the same domain functions as the mobile app. Anything an agent creates or records
carries a **"created by AI"** mark, so you can always tell what you did from what an agent did.

The app follows a few design rules:

- **One tap to resolve.** Completing an activity, "went / missed" on an event and a quick habit
  log never open another screen.
- **Opens on Today.** Every other screen is at most two taps away.
- **Two levels, never merged.** *Keeping the streak* (flame) and *meeting the daily goal*
  (trophy) always appear side by side, as separate signals.
- **The past stays visible and editable.** Every past day shows done, missed or no record.
- **The app displays rules but never computes them.** Points, streaks and statuses come from the
  server. The app only applies optimistic updates.

> The app UI is in Brazilian Portuguese, and so are the domain identifiers. The HTTP and MCP
> boundaries (routes, fields, tool names) are in English.

## Screenshots

All screenshots use the app's bundled sample data.

| Today | Agenda | Habits | Habit streak |
|:---:|:---:|:---:|:---:|
| <img src="docs/readme/screen-today-light.webp" alt="Today screen, light theme" width="200"> | <img src="docs/readme/screen-agenda-light.webp" alt="Agenda with the month calendar, light theme" width="200"> | <img src="docs/readme/screen-habits-light.webp" alt="Habits list with the overall streak, light theme" width="200"> | <img src="docs/readme/screen-streak-light.webp" alt="Streak screen of one habit, light theme" width="200"> |
| <img src="docs/readme/screen-today-dark.webp" alt="Today screen, dark theme" width="200"> | <img src="docs/readme/screen-agenda-dark.webp" alt="Agenda with the month calendar, dark theme" width="200"> | <img src="docs/readme/screen-habits-dark.webp" alt="Habits list with the overall streak, dark theme" width="200"> | <img src="docs/readme/screen-streak-dark.webp" alt="Streak screen of one habit, dark theme" width="200"> |
| The day at a glance: progress ring, habits and the timeline. | Month calendar and the day's items, resolved with one tap. | Overall streak, the week and each habit's daily goal. | A Duolingo-style streak with goal, calendar and records. |

## Features

### Calendar with Google Calendar–level series

- Two item types. **Events** have a time (or last all day) and take a check-in: *went* or
  *missed*. **Activities** are things to do on a day, with an optional time, and are
  *completed*. Converting an item to the other type changes the whole series.
- Repeat rules: daily or every N days, chosen weekdays, weekly, every N weeks, monthly on day N,
  monthly on the Nth or last weekday. A series can end never, on a date or after N times.
- Each past day has a status: **done**, **missed** (activity not completed, or event marked
  "missed") or **no record** (event with no check-in).
- Edit or delete with **this / following / all**. "All" **preserves the past**: changes to time,
  weekdays or the rule apply from today on (the series splits today), while past occurrences keep
  their dates, statuses and points. Title and description change everywhere.
- Moving an occurrence shifts the rule the way Google Calendar does. If a one-off change no longer
  fits the new rule, the API returns it, and the app (or the agent) tells you.

### Habits with points and streaks

- Difficulty per link: **easy 1**, **medium 2**, **hard 3** points. One item can count toward
  several habits, each link with its own difficulty. Habits also take quick logs for things done
  outside the calendar, such as "Read 20 pages".
- **Daily goal per habit** (4 points by default). Points above the goal go into history but not
  into the day's progress.
- **Per-habit streak**: consecutive days with at least one entry. Days outside the habit's active
  weekdays don't break it. **Overall streak**: one entry in any habit keeps the day.
- **"Only yesterday recovers."** Today and yesterday fully count. Older days are **frozen**:
  logging or undoing there corrects the points history but leaves streaks, daily goals and
  records unchanged.
- Goal and active-weekday changes apply from today on. Archiving hides a habit without deleting
  its history.

### Android streak widget

- A 2×1 home-screen widget showing the overall streak over an illustration, in the spirit of
  Duolingo's streak tiles.
- States: **active** (kept today), **at risk** (not yet), **let's start** (no streak) and rest
  day. Each state has art for morning, afternoon and evening, plus a calm late-night variant:
  **23 illustrations** in all.
- When a state and period has several illustrations, the widget picks one at random and keeps
  it for the whole period, so it doesn't change on every refresh. Tapping the widget opens Today.

<p align="center">
  <img src="docs/readme/widget-strip.webp" alt="Four widget illustrations: streak kept, last chance, let's start and night" width="100%">
</p>

<details>
<summary>All 23 widget illustrations</summary>
<br>
<p align="center">
  <img src="docs/readme/widget-arts.webp" alt="The full catalog of 23 widget illustrations, by state and time of day" width="720">
</p>
</details>

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/readme/app-icon.png" alt="LifeLogs app icon: the yellow mascot inside a streak ring" width="128"><br><sub>App icon: the mascot inside the day's ring</sub></td>
    <td align="center" width="50%"><img src="docs/readme/screen-widget-settings.webp" alt="Widgets screen in Settings with the widget preview" width="200"><br><sub>Settings › Widgets, with a live preview</sub></td>
  </tr>
</table>

### Light and dark theme

The app follows the system appearance, and you can override it in Settings.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    App["Expo app<br/>(Android · web preview)"]
    Widget["Android widget"]
    Agents["AI agents<br/>(any MCP client)"]
  end

  subgraph API["apps/api · one Fastify process"]
    REST["REST routes<br/>src/rotas"]
    MCP["MCP server<br/>POST /mcp · src/mcp"]
    Domain["Domain<br/>src/dominio"]
  end

  App -- "HTTPS · bearer token" --> REST
  Widget -- "GET /today" --> REST
  Agents -- "Streamable HTTP" --> MCP
  REST --> Domain
  MCP --> Domain
  Domain --> DB[("PostgreSQL 16")]

  Shared["packages/shared<br/>Zod contracts"] -.-> REST
  Shared -.-> MCP
  Shared -.-> App
```

**Domain first.** All business rules live in `apps/api/src/dominio/`: recurrence, scopes,
statuses, points, streaks and accounts. It is also the only layer that talks to the database.
REST routes and MCP tools are **two thin facades** over it. They validate input, call the domain
and format the reply. A rule that exists in only one facade is a bug.

**MCP as a first-class client.** The MCP server is not a wrapper around the REST API. It runs
in the same process at `POST /mcp` and calls the same domain functions. That means one deploy and
no duplicated rules. Each tool call resolves the single account and runs with `porIa: true`, so
writes get the "created by AI" mark. Replies are short text with the ids the agent needs for its
next step. The server ships 20 tools, including `get_today`, `list_agenda`, `create_event`,
`update_item` (with scope), `check_in`, `log_habit`, `get_habit_history` and a `batch` tool that
runs up to 30 operations in order.

**The layering is tested, not just documented.** `apps/api/tests/camadas.test.ts` uses the
TypeScript compiler API to resolve every import in `src/`, including `import type`, re-exports,
dynamic `import()` and indirect re-exports of the Prisma client. It fails if anything outside
`src/dominio/` (apart from the Prisma client factory and the composition root) can reach the
database. `tests/fachadas.test.ts` checks that a REST route and its MCP twin tell the same story.

## Technical highlights

- **Hand-rolled recurrence, time zones and DST.** No date library. Calendar math is built on
  `Intl.DateTimeFormat`, and series are expanded at read time from wall-clock time in the user's
  time zone. On a DST gap, a non-existent time moves forward and keeps its duration. On a
  repeated hour, the first one wins, as in Google Calendar and RFC 5545.
- **Property tests with an oracle.** Recurrence, scope edits, habits and streak freezing are
  tested on many randomly generated rules with a fixed seed (`QA_SEMENTE` changes it). A naive
  day-by-day oracle checks the optimized expansion.
- **Frozen streaks.** Each points entry stores `conta_para_ofensiva` ("counts for streak"),
  decided once at write time (today or yesterday: yes; older: no) and never changed. Undo sets
  `desfeito_em` instead of deleting the row. Late corrections therefore fix the history without
  rewriting past streaks or records.
- **Versioned habit settings.** Daily goal, active weekdays and archived state are stored as
  versions with a start date (`versoes_de_habito`). Every past day is judged by the rules that
  were in force on that day.
- **Rotating refresh tokens with reuse detection.** Access tokens are HMAC-signed and short-lived
  (15 min). Refresh tokens are opaque, stored only as hashes and rotated on every use. Presenting
  a token that was already rotated revokes the whole session. The app runs refreshes
  single-flight, so parallel requests wait for one refresh.
- **Passwords with Node's `scrypt`.** No extra dependency. Comparisons run in constant time.
- **Progressive login throttling.** After repeated failures for one email, each attempt must wait
  longer (2 s, 4 s, 8 s… capped at 5 min). Someone who knows your email can slow you down but
  not lock you out. A per-IP limit handles bursts.
- **Widget art as a bitmap, text as native views.** The illustrations are SVGs drawn from the
  app's mascots and rendered as an image by the widget host. The streak number and phrase are
  native text views on top. The widget never computes the streak: it reads the server's numbers
  and caches the last good reading.
- **pnpm monorepo with shared Zod contracts.** `packages/shared` defines every request and
  response once, and the API, the MCP tools and the app all import them.
- **Tests against a real database.** API tests run against Postgres, in a separate `*_test`
  database that the suite refuses to run without. Together with the app tests, there are over
  800 automated tests.

## Monorepo layout

```
apps/
  api/                  Fastify 5 + Prisma 6 + MCP SDK
    prisma/             schema and migrations
    src/dominio/        business rules and the only database access
    src/rotas/          REST routes (thin facade)
    src/mcp/            MCP server and one file per tool (thin facade)
    tests/              Vitest: domain, API, MCP, property tests, layer guard
  app/                  Expo SDK 58 + expo-router (Android; web for preview)
    src/app/            screens: Today, Agenda, Habits, Projects, habit, streak, settings
    src/widget/         Android streak widget, art catalog and SVG sources
    src/dados/          view types and the sample dataset
packages/
  shared/               Zod contracts shared by API, MCP and app
```

## Getting started

### Prerequisites

- **Node 24** (see `.node-version`)
- **pnpm 9** (pinned via `packageManager`; `corepack enable` picks it up)
- **Docker** (for the local Postgres)

### Run the API

```sh
pnpm db:up                                  # Postgres 16 on 127.0.0.1:5433
pnpm install                                # also runs prisma generate
cp apps/api/.env.example apps/api/.env      # dev defaults work as-is
pnpm db:migrate                             # apply migrations to the dev database
pnpm dev                                    # API on http://127.0.0.1:3340, MCP on /mcp
```

`GET http://127.0.0.1:3340/health` should answer `{"status":"ok","database":"up"}`. In
development the API listens on loopback only, and the database port is published on
`127.0.0.1` only.

### Run the app with sample data

The app normally shows what the API returns. To explore it with a full dataset (habits, history
and streaks), start it with the **sample-data flag**:

```sh
EXPO_PUBLIC_DADOS_EXEMPLO=1 pnpm --filter @lifelogs/app web    # http://localhost:8081
```

Sign-in still goes through your local API. On the first launch, create an account: sign-up only
works while the database has no user, which makes it a single-user app. After you sign in, every
screen runs on the bundled sample data, and taps (complete, check in, log, undo) stay in memory.
The flag only works in development builds. Production bundles don't contain the sample data at
all, because the import is behind `__DEV__`.

**On an Android phone (Expo Go, USB):**

```sh
adb reverse tcp:3340 tcp:3340     # the phone reaches the API on your machine
adb reverse tcp:8081 tcp:8081     # and the Metro bundler
cd apps/app && EXPO_PUBLIC_DADOS_EXEMPLO=1 npx expo start --localhost
```

Open `exp://127.0.0.1:8081` in Expo Go. Expo Go's version must match SDK 58. The app defaults
to `EXPO_PUBLIC_API_URL=http://localhost:3340`, so you only need to set that variable if your API
runs somewhere else.

The widget doesn't run in Expo Go. To try it, use a development build (`npx expo run:android` in
`apps/app`, Android SDK required).

### Connect an agent

With the API running and an account created, point any MCP client at the local endpoint. For
example, with Claude Code:

```sh
claude mcp add --transport http lifelogs http://127.0.0.1:3340/mcp
```

You can also browse the tools with `npx @modelcontextprotocol/inspector`. Locally, `MCP_TOKEN`
can stay empty. If you set it, send it as `Authorization: Bearer <token>`.

### Checks

```sh
pnpm typecheck                                  # shared, API and app
pnpm test                                       # API (Vitest, needs the database) + app (Jest)
pnpm build                                      # shared + API into apps/api/dist
QA_SEMENTE=42 pnpm --filter @lifelogs/api test  # property tests with another seed
```

API tests use `TEST_DATABASE_URL` from `apps/api/.env`. The suite creates and migrates that
database itself and refuses to run unless its name ends in `_test`.

## Deploying

The API is a plain Node service plus a Postgres database, so any host that runs Node 24 can serve
it.

| Step | Command |
|---|---|
| Build | `pnpm install --frozen-lockfile && pnpm build` |
| Start | `NODE_ENV=production pnpm --filter @lifelogs/api start` (runs `prisma migrate deploy`, then the API) |
| Health check | `GET /health` |

The `prisma` CLI is a dev dependency and is needed at start for migrations. Make sure your build
installs dev dependencies (avoid setting `NODE_ENV=production` at build time). The repository
includes a `railway.json` with these commands.

**Environment variables** (see `apps/api/.env.example` for details):

| Variable | Required in production | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `HOST` | yes (`0.0.0.0`) | defaults to loopback |
| `PORT` | usually injected by the host | defaults to 3340 |
| `AUTH_SECRET` | yes, at least 32 chars | signs access tokens |
| `MCP_TOKEN` | yes, at least 32 chars | bearer secret for `/mcp` |
| `MCP_ALLOWED_HOSTS` | yes | public hostname(s) accepted on `/mcp` (DNS-rebinding guard) |
| `TRUST_PROXY_HOPS` | behind a proxy | how many proxies to trust for the client IP |
| `SIGNUP_EMAIL` | yes (production) | the only email allowed to create the account; the API refuses to start without it |
| `CORS_ORIGINS` | optional | browser origins allowed on REST |

In production, the API refuses to start when a required secret is missing or too short. The
error names the variable and never prints its value. Generate secrets with `openssl rand -hex 32`
and keep them in your host's secret store, never in the repository.

To build an Android APK against your own API, set `EXPO_PUBLIC_API_URL` at build time, since it
is embedded in the bundle.

## Status and roadmap

**v1.0.0**: calendar with series and scopes, habits with points and streaks, the Android streak
widget, light and dark themes, and the MCP server for agents.

Next:

- **Notifications**: server-sent push (Expo Push) driven by a clock in the API, so items created
  by an agent can alert you while the app is closed.
- **Projects and kanban**: the Projects tab is a placeholder for now.
- **OAuth for MCP**: will replace the static bearer secret, so OAuth-only clients can connect.

## License

[MIT](LICENSE) © 2026 yjdutra
