# Pig & Pin Golf Invitational PWA 🏌️

A mobile-first Progressive Web App for a **12v12, Ryder-Cup–style golf tournament**. Players enter gross scores on their phones; the app computes net scores, hole winners, live match status, and full historical stats in real time. Everyone else watches live, read-only.

The Firebase project and default Hosting site are both `pigandpingolf`. The default tournament series is `pigandpin`.

> **AI agents / coding assistants:** read [AGENTS.md](AGENTS.md) — it's the canonical technical guide.

---

## What it does

- **Live match-play scoring** in four formats — Singles, Two-Man Best Ball, Two-Man Shamble, Two-Man Scramble — with automatic net scoring, hole winners, dormie/early-close logic, and per-hole stroke handicaps.
- **Cup leaderboard** with a live score tracker (points to win, confirmed vs. projected).
- **Round pages & recaps** — schedule, per-round scores, skins games (gross/net pots), and rich Round Recaps (scoring leaders, per-hole averages, vs-all records).
- **Teams & rosters** by tier (A/B/C/D), team colors and logos.
- **Player profiles** — lifetime and per-series records, format breakdowns, badges, head-to-head.
- **Tournament history** — every past event, read-only.
- **Captains' live snake-draft** for setting pairings, and a pre-draft **Draft Pool** dashboard.
- **Sportsbook** — peer-to-peer wagers (match bets, over/unders, round & futures markets) with an in-play view and a settle-up ledger.
- **Chat & trash talk** — match threads and a tournament-wide feed with emoji reactions and replies.
- **Push notifications** (chat, bets, match & tournament events) with per-category preferences.
- **Installable PWA** — offline-tolerant scoring that queues and syncs on reconnect; auto-updates after deploys.
- **Admin console** (`/admin`) — manage tournaments, rounds, matches, players, courses, handicaps, locks, and score corrections.

## Tech stack

- **Frontend:** React 19, Vite 7, TypeScript 5.9 (strict), Tailwind CSS 4, `vite-plugin-pwa`. PWA served via Firebase Hosting.
- **Backend:** Firebase Cloud Functions Gen-2 (TypeScript, Node 22) — Firestore triggers + HTTPS callables.
- **Data / auth:** Cloud Firestore (real-time `onSnapshot`), Firebase Authentication (email/password sign-in for linked players), FCM (web push).

## Repository layout

| Path | What's there |
|---|---|
| [`pigandpin-ui/`](pigandpin-ui/) | React + Vite frontend (the PWA) |
| [`functions/`](functions/) | Cloud Functions — scoring, stats, betting, chat, notifications, drafts, admin |
| [`scripts/`](scripts/) | Break-glass admin scripts (seeding, exports, auth linking) — see [`scripts/README.md`](scripts/README.md) |
| Root | `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `.firebaserc` |
| [`AGENTS.md`](AGENTS.md) | Deep technical guide (architecture, data model, scoring contracts) |

## Getting started (local dev)

**Prerequisites:** Node 22, `npm`, and the Firebase CLI (`npm i -g firebase-tools`).

```bash
# 1. Frontend
cd pigandpin-ui
cp .env.example .env.local        # optional push key and rules notebook URL
npm install
npm run dev                       # http://localhost:5174

# 2. Functions (optional — for backend work)
cd ../functions
npm install
npm run build
npm run serve                     # local Functions and Firestore emulators
```

The frontend uses the registered Pig & Pin web app in `pigandpin-ui/src/firebase-config.json`. Its public SDK configuration is checked in so every checkout connects to the same project.

For the first launch, create the default Firestore database, enable Email/Password sign-in and configure admin-provisioned accounts in `pigandpingolf`. Deploy the rules and indexes, configure the Functions secrets used by the app (including `XAI_API_KEY` for Rules Official), then deploy Functions and Hosting. Create and link the first administrator in the new project before setting up the tournament in `/admin`.

### Everyday commands

```bash
# pigandpin-ui/
npm run build      # tsc -b && vite build   (type errors block the build)
npm run lint       # eslint .
npm run test:run   # vitest, single run

# functions/
npm run build      # tsc
npm run test:run   # vitest (scoring + stats suites)
```

## Deploying

Build before deploying. The predeploy hooks check that the resolved Firebase project is `pigandpingolf`. Run each command below from the repository root.

```bash
# Frontend
npm --prefix pigandpin-ui run build && firebase deploy --project pigandpingolf --only hosting

# Cloud Functions
npm --prefix functions run build && firebase deploy --project pigandpingolf --only functions

# Security rules / indexes  (deploy indexes BEFORE code that queries them)
firebase deploy --project pigandpingolf --only firestore:rules
firebase deploy --project pigandpingolf --only firestore:indexes
```

## How the app works (in one breath)

Players write a gross score to a single field (`matches/{id}.holes.{N}.input`). A Cloud Function recomputes match `status` and `result` on every write. When a match closes, per-player stat records are written and rolled up into lifetime/per-series aggregates. The UI subscribes to Firestore in real time, so scores, standings, and stats update live on every phone. Security rules keep the whole database public-read while allowing players to write **only** their own hole scores; everything else is written server-side.

Full data model, collection reference, scoring contracts, and the Cloud Functions map are in **[AGENTS.md](AGENTS.md)**.

## For tournament admins

Day-to-day setup lives in the in-app **Admin console** at `/admin` (admin accounts only): create/edit tournaments, rounds, matches, players, and courses; set handicaps; lock/unlock rounds and matches; override scores; and recompute stats. The [`scripts/`](scripts/) folder holds break-glass equivalents (bulk seeding, auth-account linking, exports) for when the UI can't do something or auth is down mid-event — see [`scripts/README.md`](scripts/README.md), including the player onboarding / login flow.

## Further reading

- **[AGENTS.md](AGENTS.md)** — architecture, Firestore collections, scoring & stats contracts, function map, conventions (the technical bible).
- **[SCORING-LEADERS-IMPLEMENTATION.md](SCORING-LEADERS-IMPLEMENTATION.md)** — round-recap scoring-leaders feature.
- **[scripts/README.md](scripts/README.md)** — seeding, exports, and player auth workflow.
