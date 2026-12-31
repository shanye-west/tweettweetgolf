# AGENTS.md — Tweet Tweet Golf PWA

Canonical, tool-agnostic guide for AI coding agents (Claude Code, Cursor, Copilot, Codex, Aider, …) working in this repo. **This is the source of truth**; `CLAUDE.md` and `.github/copilot-instructions.md` are thin pointers to this file. Human contributors: start with [README.md](README.md).

---

## Current Invitational

The production app runs two-day best-ball stroke play. See README.md for roster, partner draw, foursomes, offline score entry, official awards and deployment. The frontend routes under `tweettweetgolf-ui/src/invitational/` share the pure scoring model in `functions/src/invitational/model.ts`. Live Firebase Functions are exported from `functions/src/app/index.ts`. The Cup architecture described further below is inherited reference material.

## Friends app (in progress)

The app is being turned into the group's everyday round app: individual rounds, side games, skins across tee times, a unified who-owes-whom ledger, and betting. The plan has six phases:

1. members
2. outings + scorecard
3. games
4. ledger, bets and notifications
5. team competitions
6. Cup cleanup

Do **not** re-export the Cup engine (`functions/src/index.ts`) wholesale; bring pieces back onto the new model.

**Membership (phase 1)** lives in `functions/src/callables/memberOps.ts`. Its pure, tested validation is in `helpers/members.ts`.
- **Joining:** the app serves one friends group, so signup is open — no invite code. A new user creates an email/password account on `/login`, then calls `joinClub` with their name. That creates their `players/{pFirstLast}` doc with `authUid` and the playerId claim; their email goes in `private/profile`. New members are never admins; an admin grants it from Players admin. Admins can delete unwanted players from Players admin.
- **Profile:** players edit their own name, `handicapIndex` and GHIN number on `/profile` via `updateMyProfile`/`getMyProfile`. The handicap index is public on the player doc; the GHIN number is private.
- **Handicaps:** admins bulk-edit indexes with `setPlayerHandicaps` from Players admin. Plus handicaps are stored as negative numbers.

**Navigation (everything from "your" point of view, TheGrint-style).** Bottom tabs in `invitational/Shell.tsx`: Home `/` (activity feed), Rounds `/rounds` (your rounds: playing now, upcoming, history), Play `/play` (raised centre button: keep score or start a round), Friends `/friends` (the group; `/friends/:id` is a profile), Me `/me` (your profile plus settings; `/me/edit` edits it; Admin is reached from here). Profiles and stats come from `rounds/stats.ts` over the shared `useOutings()` list, filtered client-side. The Invitational pages are no longer routed (no "Events"); their code stays for the team-events phase.

**Native iOS app (Capacitor 7).** `tweettweetgolf-ui/ios/` wraps the same built web app (`dist/`) in a native shell. It uses Swift Package Manager, so no CocoaPods; the project was unpacked from Capacitor's SPM template because `cap add ios --packagemanager SPM` in 7.x lowercases the flag and demands CocoaPods anyway.
- **Commands:** `npm run ios:sync` builds and copies into `ios/`; `npm run ios` also opens Xcode. Bundle id: `com.tweettweetgolf.app` (`capacitor.config.ts` and the Xcode project).
- **Native-only behaviour, via `isNativeApp()` in `src/native.ts`:**
  - Auth uses `initializeAuth` instead of `getAuth`, which can hang in WKWebView. The session is stored in the iOS Keychain (`src/keychainPersistence.ts`), because iOS can purge WebView storage and that signed players out. IndexedDB is listed second only so older sessions migrate. Never call `setPersistence` in the native app.
  - Face ID / Touch ID sign-in (`src/biometrics.ts`, `@capgo/capacitor-native-biometric`): after a password sign-in the app offers to save the email and password in the Keychain. The login screen then shows "Sign in with Face ID". It can be turned off from Me. It needs `NSFaceIDUsageDescription` in Info.plist.
  - No service worker; the app updates when a new build is installed.
  - Push is native: `@capacitor-firebase/messaging` gets an FCM token from the Firebase iOS SDK, and `registerPushToken` stores it with `platform: "ios"`. `buildPushMessages` in `messaging/notify.ts` sends iOS tokens a `notification` + APNs alert and keeps web tokens data-only. Native push needs `ios/App/App/GoogleService-Info.plist`, the `aps-environment` entitlement (`App/App.entitlements`), the APNs auth key uploaded in Firebase console → Cloud Messaging, and the APNs token forwarding in `AppDelegate.swift`. The plugin calls `FirebaseApp.configure()`, so the app crashes at launch without the plist.
  - Round notifications (`outings/notifications.ts` + `notify()`): `roundInvite` (added to a round, from `saveOuting`), `roundFinal` / `friendRound` (sent once when a round first goes final, from `setOutingStatus`, guarded by `finalNotifiedAt`), and `birdieAlert` (birdie or better while live, from `onOutingCardWrite`). Players toggle them on `/me/notifications`.
  - Install prompts are hidden.
- **Xcode 27 / iOS 27 requirements:**
  - The minimum iOS version is 15.0, set in both the Xcode project and `CapApp-SPM/Package.swift`. Xcode 27 rejects 14.
  - The app must adopt the UIScene lifecycle, or iOS 27 kills it at launch (`EXC_BREAKPOINT` in `UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`). `SceneDelegate` lives in `AppDelegate.swift`, and `UIApplicationSceneManifest` in `Info.plist` loads `Main.storyboard`.
  - Keep both of these if the `ios/` folder is ever regenerated.
- **TestFlight releases (paid team `8954SCC88K`):**
  - The app is iPhone-only (`TARGETED_DEVICE_FAMILY = 1`). An iPad target would have to support all four orientations, and App Store Connect rejects it otherwise.
  - `ITSAppUsesNonExemptEncryption` is false, so there's no export-compliance prompt.
  - Per release:
    1. Bump `CURRENT_PROJECT_VERSION` in `project.pbxproj`. It must increase for every upload.
    2. Run `npm run ios:sync`.
    3. Run `xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath <path>/App.xcarchive -allowProvisioningUpdates archive`.
    4. Run `xcodebuild -exportArchive -archivePath <path>/App.xcarchive -exportOptionsPlist <opts> -exportPath <path>/export -allowProvisioningUpdates`.
  - The ExportOptions for step 4 are `method=app-store-connect`, `destination=upload`, and `teamID=8954SCC88K`. Uploading uses the Apple ID signed into Xcode.
  - Ship hosting and the iOS build together so the PWA and the iPhone app stay in step.
- **Course GPS (native only, iOS 18+):** a full-screen SwiftUI/MapKit hole map with live yardages, for all members. Hidden in the PWA and on older iPhones.
  - **Code:** `ios/App/App/CourseGPS/` has the screen, geometry, location and `CourseGPSPlugin`, an app-local Capacitor plugin registered in `BouncyBridgeViewController.capacitorDidLoad`. The web side is `src/courseGps.ts`. It opens from the group scorecard (`GroupCard.tsx`) and the Play tab (`MyRound.tsx`).
  - **Course maps:** bundled JSON in `ios/App/App/CourseMaps/` (Torrey Pines North and South). A round gets the GPS button when its course name matches a `GPS_COURSES` entry; there is no Firestore field.
  - **Adding a course:** add it to `COURSES` in `ios/tools/build_course_map.py` and run the script. Compare the printout with the scorecard, add the JSON to the App and AppTests targets, add it to `GPS_COURSES`, and add a data test. Check every hole on satellite. Never invent coordinates.
  - **Known gap:** South 10's line starts at a 417-yard tee, because the 454-yard back tee isn't in OpenStreetMap. This only affects yardages measured from the tee.
  - **Rules to keep:** live location is never sent, stored or logged. The only saved spots are shots the player marks, and those stay on the phone. No slope-adjusted distances (Rules of Golf). The OpenStreetMap credit link must stay on screen (license).
- **Shot tracker (native only, iOS 18+, GPS courses only):** one shot list per hole, filled by the Mark button on the GPS screen, Siri, typing or dictation, and the hole editor. Strokes gained and an Apple Watch app are planned, not built.
  - **Code:** `ios/App/App/ShotTracker/`. `ShotModel` holds shots and the merge and duplicate rules, `ShotReader` turns golf talk into shots, `ShotStore` saves, `ShotIntents` is Siri, and `HoleShotsView` is the editor. `useShotRound` in `src/courseGps.ts` sends the live round and my scores to the phone.
  - **Storage:** JSON on the phone only (Application Support/ShotTracker). Nothing goes to Firestore.
  - **Rules to keep:** never invent a shot or distance; the card's score shows what's missing. Siri uses only what's said, never the phone's location, because the phone may be in the cart.
  - **`ShotReader` is plain rules, not AI.** Apple's on-device model was tried and invented shots. When it misreads a phrase, add the phrase to `ios/App/AppTests/GolfTalk.swift`, then fix the rule.
  - **Tests:** `xcodebuild test -project ios/App/App.xcodeproj -scheme App -destination 'platform=iOS Simulator,name=<iPhone>'` runs `AppTests`.
- **Free-account device testing:** build with `xcodebuild -allowProvisioningUpdates` using the Personal Team, which is already set in the project. Install with `xcrun devicectl device install app`. The build expires after 7 days.
- **PWA unaffected:** the PWA on Hosting is unaffected and still the primary distribution. Android (`cap add android`) is planned later.

**Rounds (phase 2).** An `outings/{id}` doc is one day at one course.
- **Contents:** a frozen copy of the course, `groups[]` (tee times of 1-4 players, ids `g1`, `g2`, …), `players[]` with each handicap index copied in when the player is added, `organizerIds`, and `status` (`live` or `final`).
- **Scores:** stored in `outings/{id}/cards/{groupId}_{hole}`, using the same per-hole card pattern as the Invitational.
  - Clients write `gross`/`pins` directly, so the offline queue carries them.
  - The rules allow a write only from a uid in the card's `authorizedUids` (the group's linked players plus the organizers), and only while the round is `live`.
- **Callables:** `callables/outingOps.ts` provides `saveOuting`, `setOutingStatus`, `deleteOuting` and `overrideOutingScore`.
  - Any member can create a round; only an organizer or an admin can edit it.
  - A group that already has scores can't change its players.
  - Rounds are capped at 20 groups because of Firestore's 500-writes-per-transaction limit.
- **Results for the feed:** the `onOutingCardWrite` trigger (`outings/resultsTrigger.ts`) recomputes the written card's group with `groupResults()` and patches `outings/{id}.results.<playerId>` (gross, net, par, thru, birdies, eagles). The home activity feed reads only outing docs, never cards. `saveOuting` merges, so it must never overwrite `results`.
- **Model:** the pure model, with standings, strokes and group validation, is `functions/src/outings/model.ts`. The UI imports it from `tweettweetgolf-ui/src/rounds/data.ts`.
- **Pages:**
  - `/` lists the group's rounds
  - `/rounds/new` and `/rounds/:id/edit` create and edit a round
  - `/rounds/:id` shows the leaderboard and tee times
  - `/rounds/:id/card/:groupId` is the group scorecard
  - `/play` opens my current card
- **Invitational:** it now lives at `/invitational/*`; `/event/:id/*` is unchanged.
- **Testing:** no emulators; the owner tests in production. Cover pure logic with vitest, check `firestore.rules` with the Firebase rules validator, and verify end to end in prod after deploying.

## Golden rules (read before doing anything)

1. **Production is the only environment.** There is effectively one Firebase project — prod (`tweettweetgolfapp`). Both the default and prod aliases resolve to `tweettweetgolfapp`. Every deploy and every emulator-free run touches **prod data**. **Firebase writes and deployments are allowed without a separate confirmation when needed to complete the user's requested work**, including Firestore writes, `firebase deploy`, and scripts in `scripts/`. Keep changes within the requested scope, build and validate before deploying, and confirm the target project is `tweettweetgolfapp`. Ask before destructive or irreversible actions that the user has not already authorized. Reads, builds, lints, and tests are safe.
2. **`tsc` is the feedback loop.** The frontend `build` runs `tsc -b` first, so type errors block the build. Run builds/typecheck after edits; treat that as primary validation.
3. **Keep scoring & rules green.** Scoring logic and `firestore.rules` are covered by extensive tests; never change them without `cd functions && npm run test:run` passing.
4. **Strict TypeScript, no `as any`.** Narrow with the type guards in `tweettweetgolf-ui/src/types.ts` instead of casting.

## Monorepo layout

- **`tweettweetgolf-ui/`** — React 19 + Vite 7 + TypeScript 5.9 + Tailwind 4 frontend (the PWA).
- **`functions/`** — Firebase Cloud Functions Gen-2 (TypeScript, Node 22). Firestore triggers + HTTPS callables for scoring, stats, betting, chat, notifications, drafts, and admin ops.
- **`scripts/`** — Break-glass admin Node/TS scripts (seeding, exports, auth linking). Bypass callable auth/rate-limits and write straight to Firestore with a service account. See `scripts/README.md`.
- **Root** — Firebase config: `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `.firebaserc`.

## Commands

```bash
# Frontend (tweettweetgolf-ui/)
cd tweettweetgolf-ui && npm run dev        # Vite dev server (PWA enabled in dev)
cd tweettweetgolf-ui && npm run build      # tsc -b && vite build  ← primary check
cd tweettweetgolf-ui && npm run lint       # eslint .
cd tweettweetgolf-ui && npm run test:run   # vitest single run

# Functions (functions/)
cd functions && npm run build     # tsc
cd functions && npm run test:run  # vitest single run (scoring/stats suites)
cd functions && npm run serve     # build + Firebase emulators (local only)

# Deploy (manual, no predeploy build hooks — BUILD FIRST; verify target is tweettweetgolfapp)
cd tweettweetgolf-ui && npm run build && firebase deploy --project tweettweetgolfapp --only hosting
cd functions && npm run build && firebase deploy --project tweettweetgolfapp --only functions
firebase deploy --project tweettweetgolfapp --only firestore:rules
firebase deploy --project tweettweetgolfapp --only firestore:indexes
```

When a change needs new indexes, **deploy indexes before** the functions/hosting that query them.

## Inherited Cup architecture & data flow

1. A player writes a gross score to `matches/{id}.holes.{N}.input` — the **only** field clients may write (enforced by security rules).
2. `computeMatchOnWrite` (Firestore trigger) recomputes `status` + `result` on every match write. It caches round context on the match doc (`_lastComputed`) and guards re-runs with `_computeSig` to avoid redundant work.
3. When a match closes (`status.closed === true`), `updateMatchFacts` writes one immutable `playerMatchFacts/{matchId}_{playerId}` doc per rostered player (outcome, hole-by-hole `holePerformance`, momentum/clutch/ball-usage stats, context).
4. `aggregatePlayerStats` rolls those facts up into `playerStats/{playerId}/bySeries/{series}` (and `byTournament`/`byRound`).
5. `computeRoundTotals` denormalizes per-round point totals onto the round doc; `computeRoundSkins` computes skins; betting-settlement triggers settle wagers on match/round completion.
6. The frontend uses Firestore `onSnapshot` listeners (see `tweettweetgolf-ui/src/hooks/`) so all UI updates live.

Editing an earlier hole can **reopen** a closed match if the math changes; facts are deleted/rewritten accordingly. Triggers are marked `retry: true` and are idempotent so requeued/out-of-order deliveries (e.g. a burst of offline writes replaying) are safe.

## Firestore collections

Most collections are **public-read**, but the group's private data is **signed-in-read**: `bets`, `betSettlements`, and `comments` (+ `comments/*/replies`) require `request.auth != null` (the /sportsbook and /chat pages are also gated client-side by `RequireAuth`). Clients may write only two narrow things: a match's `holes` map and their own notification read-state (`read`/`readAt`) — **the top-level `players` doc is server-only-write** (no client self-link). Everything else is written by Cloud Functions via the Admin SDK, which bypasses rules.

| Collection | Purpose |
|---|---|
| `tournaments/{id}` | `active` (one at a time), `series`, `year`, `teamA`/`teamB` (`rosterByTier`, `handicapByPlayer`, captain ids, color, logo), `roundIds[]`, `draftPool`, feature flags (`openPublicEdits`, `hideDraftPool`, `commentsEnabled`, `sportsbookEnabled`, …) |
| `players/{id}` | `displayName`, `authUid` (account link; query key), `isAdmin`. Docs are keyed by **player id** (e.g. `pShane`), not auth uid. **PII lives in the server-only subcollection `players/{id}/private/profile`** (`email`, `scoutingNotes`) — `allow read,write: if false`, reachable only by the Admin SDK (the `getPlayerPrivate` admin callable); it is **not** on the world-readable doc. |
| `rounds/{id}` | `tournamentId`, `day`, `format`, `courseId`, `pointsValue`, `trackDrives`, `locked`, skins pots, denormalized `pointTotals`, `matchIds[]` |
| `matches/{id}` | `teamAPlayers`/`teamBPlayers` (`{playerId, strokesReceived[18]}`), `holes.{1..18}.input` (format-specific), computed `status`/`result`, `completed`, cache fields (`_computeSig`, `_lastComputed`) |
| `courses/{id}` | `name`, `tees`, `par`, `holes[18]` (`number`, `par`, `hcpIndex`, `yards`) |
| `playerMatchFacts/{matchId}_{playerId}` | Immutable per-player, per-match stats (see reference below) |
| `playerStats/{playerId}` | Subcollections `bySeries/{series}`, `byTournament/{id}`, `byRound/{id}` — aggregated records |
| `roundRecaps/{roundId}` | Scoring leaders, per-hole averages, vs-all records (see `SCORING-LEADERS-IMPLEMENTATION.md`) |
| `bets`, `betSettlements` | Peer-to-peer sportsbook wagers + settle-up ledger |
| `comments/{id}` (+ `replies/`) | Match-thread & sportsbook trash-talk, emoji reactions, one-level replies |
| `pairingDrafts/{id}` | Live captains' snake-draft state (phases: `staging` → `drafting` → `review` → `finalized`). `visibility` (`live`\|`private`, admin-set) decides whether the whole field can watch or only the captains/admins in `authorizedUids` |
| `pairingPlans/{roundId}__{playerId}` | One PERSON's private pre-draft mock board (both teams' pairs + matchups) — owner-only |
| `notifications`, `pushTokens` | In-app notification feed + FCM web-push tokens |
| `matchNotifyState`, `tournamentNotifyState` | Idempotency guards for push notifications |
| `rounds/{id}/skinsResults/computed` | Computed skins pots/winners (subcollection) |
| `sideEvents/{id}` | An optional, for-fun game (the 3-man scramble): `name`, `courseId`, `nine` (`front`/`back`), `payouts[]`, `locked`, `hidden`. **Awards no Cup points and records no stats** |
| `sideEventTeams/{id}` | One free-form team in a side event: `sideEventId`, `teamNumber`, `playerIds[]` (any mix of rosters), `authorizedUids[]`, `locked`, `holes.{N}.gross` |
| `captainsMatches/{tournamentId}` | The pre-draft captains' match (running singles match play between the two captains): `name`, `subtitle`, `stakes`, `playerAId`/`playerBId`, `totalRounds`, `bettingOpen`, and every round's card embedded as `rounds.{n}` (`playedOn`, `courseId`/`courseName`/`tees`, `grossA`/`grossB[18]`, `strokesA`/`strokesB[18]`). Admin-entered; **awards no Cup points and records no stats**. `tournament.hasCaptainsMatch` gates the listener — see "Captains' match" below |

## Match formats & scoring

`RoundFormat` union with format-specific hole inputs in `matches/{id}.holes.{N}.input`:

| Format | Hole input | Hole winner |
|---|---|---|
| `singles` | `teamAPlayerGross`, `teamBPlayerGross` | net vs net (`gross − strokesReceived`) |
| `twoManBestBall` | `teamAPlayersGross[2]`, `teamBPlayersGross[2]` | best **net** per side |
| `twoManShamble` | `teamAPlayersGross[2]`, `teamBPlayersGross[2]` + `teamADrive`/`teamBDrive` | best **gross** per side (no strokes) |
| `twoManScramble` | `teamAGross`, `teamBGross` + `teamADrive`/`teamBDrive` | team gross vs team gross |

- **`fourManScramble` is historical-only.** It exists in the scoring/UI paths solely to render past-tournament data. **Do not** offer it for new rounds or add it to current-format docs/selection UI.
- **Side events are not a `RoundFormat`.** The optional 9-hole games (the 3-man scramble) are stroke play between free-form teams, award no points and record no stats, so they live in their own `sideEvents`/`sideEventTeams` collections — see "Side events" below. Don't add one as a round format.
- **Handicaps**: `strokesReceived` is an 18-element array of 0/1 (course handicaps capped at 18 → never >1 stroke/hole). Applies to **singles** and **twoManBestBall** only.
- **Drive tracking**: shamble & scramble record which player's drive was used per hole (`trackDrives` on the round).
- **Match status/result**: win = full `pointsValue`, halve (AS) = half, loss = 0. Early closure when lead > holes remaining (`closed`); `dormie` when lead == holes remaining; tied through 18 → AS.
- Use the type guards in `tweettweetgolf-ui/src/types.ts` (`isSinglesFormat`, `isFourPlayerFormat`, `isDriveTrackingFormat`, …) rather than string comparisons. Hole shapes: `SinglesHoleInput`, `BestBallHoleInput`, `ShambleHoleInput`, `ScrambleHoleInput`; narrow the loose `HoleInputLoose` when the format is known. Normalize timestamps with `toDateOrNull()` and the `FirestoreTimestampLike` alias.

## Side events (the optional 9-hole games)

A **side event** is a for-fun game played alongside the Cup — currently a 9-hole 3-man scramble one afternoon. It is *not* part of the tournament:

- **No Cup points, no stats.** This is structural, not a flag: every scoring, stats, skins, betting and notification trigger fires on `matches/{matchId}` or `playerMatchFacts/{factId}`, and a side event never writes those collections. Nothing in `functions/src/scoring/`, `computeMatchOnWrite`, `updateMatchFacts` or `computeRoundTotals` knows side events exist — **keep it that way**.
- **Teams are free-form.** A player from either roster can be on any team, which the `teamAPlayers`/`teamBPlayers` match document cannot express.
- **Not on the tournament home page.** `App.tsx`/`Tournament.tsx` list `rounds` only. The hamburger menu is the sole entry point, driven by the denormalized `tournament.sideEvents[]` (`{ id, name, hidden }`) that the callables maintain, so the link costs no extra reads. `hidden` drops the link while keeping the data.
- **Stroke play, gross, admin-configurable payouts.** The page shows a top-3 podium + full standings instead of a points total. `payouts[]` is a variable-length list of `{ place, amount }`, editable at any time from the admin form; tied teams pool the places they cover and split evenly.
- Ranking is by strokes-vs-par over holes played (`thru` is displayed), which is the honest live order and collapses to raw total once everyone finishes.

Where it lives: `functions/src/callables/sideEventOps.ts`; `tweettweetgolf-ui/src/utils/sideEventScoring.ts` (pure, unit-tested ranking + payout split), `hooks/useSideEvent.ts`, `routes/SideEvent.tsx` (`/side-event/:id`), `routes/SideEventScorecard.tsx` (`/side-event/:id/team/:teamId`), `routes/admin/SideEventAdmin.tsx` + `components/admin/SideEventForm.tsx`. The leaderboard is computed entirely client-side — there is no side-event Cloud Function trigger.

## Captains' match (the pre-draft running match)

A **captains' match** is a season-long singles match between the two captains, played before the draft to settle who picks first (2027: 20 rounds; the winner chooses to draft 1st overall or defer). Rounds are played off the app; an admin enters each round's card afterwards.

- **Running match play.** The hole-by-hole margin carries from round to round (4 UP after round 1 means round 2 starts 4 UP). Each hole is decided like a Cup singles hole — net, one stroke max — by the shared `decideHole`. The match is decided the moment a lead exceeds the holes remaining (every hole of every round, counting blank holes and rounds not yet entered, so a gap can't close it early); anything entered after that shows as post-match. All square after the last round is "halved" — a tiebreak, if any, happens off-app.
- **No Cup points, no stats — structurally.** Like side events it lives in its own collection and never writes `rounds`/`matches`, so no trigger sees it. There is no trigger of its own either: the season is computed client-side from the one doc.
- **One doc, one read.** `captainsMatches/{tournamentId}` holds the settings and every card (`rounds.{n}`), so the status, the season flow graph and the round list cost a single listener. `tournament.hasCaptainsMatch` (maintained by the callables) decides whether Home / `Tournament.tsx` open it at all.
- **Home gating.** A tournament with a captains' match and no rounds yet shows only the captains' match; once Cup rounds exist the Cup sections render above it. Tournaments without one are unchanged.
- **Betting.** The Sportsbook can run four markets on it: outright winner (`captainsMatch`), a single round's winner (`captainsRound` + `captainsRoundNumber`), and two over/unders (`captainsClinchRound`, `captainsRoundsWon` + `subjectId`). There are no tee times or matches to gate them, so the book is governed by `captainsMatches/{tid}.bettingOpen` — an admin switch — and a round's own market closes once that card has any score. Nothing settles automatically: `settleCaptainsMatchBets` (admin) resolves a round or the season on demand, so a mistyped card can be fixed before money moves. The season math it settles from (`summarizeCaptainsSeason` in `helpers/captainsMatch.ts`) is a deliberate port of the client's `summarizeCaptainsMatch`; both suites assert the same real-card expectations to catch drift.
- **Cards are saved whole.** `saveCaptainsMatchRound` validates a card and replaces `rounds.{n}` wholesale (a `FieldPath` update), copying the course's name and tees when it was played on an app course. Strokes are stored per hole (`strokesA`/`strokesB`, 0/1). **Both players get strokes off their own full course handicap** — unlike Cup singles, which spin down from the lowest handicap (`helpers/strokeCalculation.ts`) — so the admin page takes each player's course handicap for the day and places each set on the course's hardest holes, or they're ticked by hand. Players lock once any card exists.

Where it lives: `functions/src/callables/captainsMatchOps.ts` + `functions/src/helpers/captainsMatch.ts` (pure validation, unit-tested); `tweettweetgolf-ui/src/utils/captainsMatchScoring.ts` (pure season math, unit-tested), `hooks/useCaptainsMatch.ts`, `components/captains/` (`CaptainsMatchSection`, `SeasonFlowGraph`, `CaptainsMatchScorecard`), `routes/CaptainsMatchRound.tsx` (`/captains-match/:tournamentId/round/:roundNumber`), `routes/admin/CaptainsMatchAdmin.tsx` + `CaptainsMatchRoundAdmin.tsx` + `components/admin/CaptainsMatchForm.tsx`.

## Cloud Functions map (`functions/src/`)

- **Seed triggers** (`onCreate`): `seedMatchBoilerplate`, `seedRoundDefaults`, `seedTournamentDefaults`, `seedCourseDefaults`; `linkRoundToTournament` (`onWrite`).
- **Scoring/stats triggers** (`onWrite`): `computeMatchOnWrite`, `updateMatchFacts`, `aggregatePlayerStats`, `computeRoundTotals`, `computeRoundSkins`.
- **Betting settlement triggers**: `settleMatchBets` (+ `scoring/betSettlement.ts` for match/over-under/round bets).
- **Notification triggers**: `notifyMatchEvents`, `notifyTournamentEvents` (`messaging/`).
- **Callables** (`callables/`, each verifies `isAdmin` server-side where required):
  - `adminOps.ts` — tournament/round/player CRUD, locks, `setPlayerAdmin`, `adminOverrideHoleScore`, `linkAuthToPlayer`.
  - `matchOps.ts` — `editMatch`, `deleteMatch`, `setMatchLock`, `seedMatch`.
  - `betsOps.ts` / `settlementOps.ts` — `createBetOffer`, `createBetChallenge`, `acceptBet`, `declineBet`, `cancelBet`, `record/confirm/cancelSettlement`, `settlePlayerFutures`, `settleCupFutures`, `settleCaptainsMatchBets`.
  - `commentOps.ts` — `postComment`, `deleteComment`, `toggleReaction`.
  - `draftOps.ts` — `createPairingDraft`, `startPairingDraft`, `submitDraftPick`, `undoDraftPick`, `resetPairingDraft`, `finalizePairingDraft`, `setPairingDraftVisibility`. `createPairingDraft` without `firstPickTeam` opens the round in `staging` (availability locked in, no coin flip yet, captains can plan); `startPairingDraft` records the flip and begins picking. `setPairingDraftVisibility` flips a round's board between `live` (whole field watches) and `private` (captains/admins only) at any point, including after finalizing — that's the reveal.
  - `pairingPlanOps.ts` — `savePairingPlan`, gated by `requirePlanner`: any admin, any captain/co-captain, **or any player listed in `tournament.planAccessPlayerIds`** (the hand-picked list of extra planners, managed from the admin tournament-settings form). Saves the caller's OWN board only: the doc id is keyed by the player id derived from auth, and `authorizedUids` holds just that person's uid, so no one reads anyone else's plan — admins included.
  - `pushOps.ts` — `registerPushToken`, `setNotificationPrefs`.
  - `statsOps.ts` — `computeRoundRecap`, `recalculateAllStats`, `recalculateMatchStrokes`.
  - `sideEventOps.ts` — `createSideEvent`, `updateSideEvent`, `deleteSideEvent`, `saveSideEventTeam`, `deleteSideEventTeam` (see "Side events"). `updateSideEvent` fans `locked` out to the team docs (the rule checks the team's own copy, so no cross-doc `get()` per score save) and keeps `tournament.sideEvents[]` in sync. `saveSideEventTeam` also takes an optional `holes` map — the admin score-override path.
  - `captainsMatchOps.ts` — `saveCaptainsMatch` (create/update; creating sets `tournament.hasCaptainsMatch`, and the players lock once any card exists), `saveCaptainsMatchRound` (validated whole-card upsert into `rounds.{n}`), `deleteCaptainsMatchRound`, `deleteCaptainsMatch` (see "Captains' match").
  - `courseOps.ts` — course CRUD.
  - `contracts.ts` — shared TypeScript request/response contracts.

## Frontend conventions (`tweettweetgolf-ui/src/`)

- **Routing**: `main.tsx` defines the router; routes are `lazyWithRecovery`-loaded (stale-chunk retry/reload after a deploy). Public routes + an admin subtree gated by `RequireAdmin`.
- **Global state via contexts**: `AuthContext`, `TournamentContext` (shared tournament + roster + player cache — reuse it, don't re-subscribe), `NotificationsContext`, `ToastContext`, `LayoutContext`.
- **Data hooks** (`hooks/`): `useMatchData`, `useRoundData`, `useTournamentData`, `usePlayerStats`, `useBets`, `useComments`, `useSkinsData`, `usePairingDraft`, `usePushNotifications`, plus offline/loading helpers (`useDebouncedSave`, `useSyncFlush`, `useResolvedLoading`, `useNetworkStatus`).
- **PWA**: `vite-plugin-pwa` with `registerType: autoUpdate`; SW registered app-wide in `main.tsx` (60s poll + on-visibility update, deferred while on a `/match/` scorecard). Offline scoring is queued and flushed on reconnect.
- **Styling**: Tailwind 4 via the Vite plugin. Theme CSS variables (`--team-a-default`, `--team-b-default`, `--brand-primary`); `theme-christmas` is the only alternate theme (there is **no dark theme** — emerald/amber/blue literals are canonical, per `components/ui/badge.tsx`). Use the shared `ui/` primitives (`Badge`, `Button`, `Card`, …).
- **Env** (`tweettweetgolf-ui/.env.local`, template in `.env.example`): optional `VITE_FIREBASE_VAPID_KEY` for web push and `VITE_RULES_NOTEBOOK_URL` for a tournament notebook. The registered web app configuration lives in `tweettweetgolf-ui/src/firebase-config.json`.

## Security rules (`firestore.rules`)

- Most collections are **public-read**, granted per-collection — there is deliberately **no `/{document=**}` wildcard** (a wildcard would override the narrower rules). The exceptions are the group's private data — `bets`, `betSettlements`, `comments` (+ `comments/*/replies`), and `pairingDrafts` — which are **signed-in-read** (`request.auth != null`, plus a per-draft `visibility` check, below); and `players/{id}/private/**` (PII), which is **server-only** (`if false`). The `/sportsbook` and `/chat` pages are gated client-side by `RequireAuth`, and the match-page comment thread shows a login prompt when signed out.
- `pairingPlans/{planId}` is the one collection gated **per-document**: `request.auth.uid in resource.data.authorizedUids`, which the server stamps with the owner's uid alone. Note the rule reads `resource.data`, so a *missing* plan also returns `permission-denied` — for your own plan that just means "nothing saved yet" (see `usePairingPlan`).
- `pairingDrafts/{roundId}` is signed-in-read **only while `visibility` is `live`** (the default, including for the older drafts that predate the field). A `private` draft narrows to `authorizedUids` — the captains/co-captains/admins stamped at creation — so a round can be drafted out of sight and revealed later by an admin calling `setPairingDraftVisibility`. A denied listener is terminal in the SDK, so `useRoundDrafts` re-subscribes to hidden rounds on a timer; that's what makes a reveal light up an already-open `/pairings-tv` board. Finalizing a private draft still creates public `matches` — the board stays hidden, the pairings don't.
- Client **match writes** are restricted to the `holes` map only (`affectedKeys().hasOnly(['holes'])`), and only for a rostered player in `match.authorizedUids` — **or** anyone when the tournament has `openPublicEdits: true` (a temporary QA toggle; turn it back off). Locked matches reject writes.
- `sideEventTeams` is the **second (and only other) client-writable collection**, with the same shape: a member of that team (`authorizedUids`) may change `holes` and nothing else, and only while unlocked. It is a top-level collection rather than a `sideEvents` subcollection precisely because `rounds/{id}/{document=**}` is server-write-only and score entry needs a direct client write for the offline queue to carry it. Both rules also assert `holes.keys().hasAll(existing keys)` — a write may never *drop* a hole, which is what stops one scorer clobbering another's entries. **Consequently, clearing a score writes `gross: null`; it never deletes the key.** `sideEvents` itself is public-read/server-write.
- `captainsMatches/{tournamentId}` is **public-read, server-write**: every card goes through the `captainsMatchOps` admin callables, so unlike `matches` and `sideEventTeams` there is no client score-entry path to guard.
- The **top-level `players` doc is server-only-write** (`allow write: if false`) — there is no client self-link path. Account linking (writing `authUid` + the private `email`) is done only by the admin `linkAuthToPlayer` callable via the Admin SDK. (The former self-link rule let any signed-in user claim an unlinked player's `authUid` — including an unlinked admin's — which this closes.) A `notifications` doc's owner may still update only `read`/`readAt`.
- **`playerId` custom claim.** `requirePlayer` (helpers/adminAuth.ts) reads the caller's player id from their ID token instead of querying `players` by `authUid` — that saved a read on every player callable. An account without the claim takes the query path once, which sets the claim. Anything that changes `authUid` must move the claim too: `linkAuthToPlayer`, `deletePlayer` and the `scripts/link-auth-to-player.ts` / `bulk-link-auth.ts` scripts do; a raw REST write of `authUid` (e.g. `setup-test-auth-2026.js`) doesn't. Admin is never a claim: `requireAdmin`, and `requirePlayer`'s lazy `isAdmin()`, read the player doc so revoking admin is immediate. A token issued before a relink keeps the old claim for up to an hour.
- **There is no working `isAdmin()` in rules** — player docs are keyed by player id, not auth uid, so `get(/players/$(uid))` never resolves. Admin authorization is enforced **server-side in the callables**; the `RequireAdmin` UI gate is UX only. Everything not client-writable is written by Cloud Functions via the Admin SDK (rules don't apply).
- **No App Check** (removed Nov 2026). The client waited on a reCAPTCHA Enterprise token before Firestore's first request, adding ~1.5 s to app start, while Firestore enforcement was never on. The only paid endpoint, `askRulesOfficial`, is bounded by its roster-player gate (`requirePlayer`), rate limit and the xAI account's spend cap. Re-adding App Check means re-initialising it in `firebase.ts` *and* turning on enforcement, or it costs startup time for no protection.
- **Rules Official**: the in-app Grok chat (`/rules-official`, `askRulesOfficial` callable) is gated to **admins only** for now — server-side (`requireAdmin`), plus a `RequireAdmin` route wrap and an admin-only menu link. Non-admins keep the free NotebookLM link even when `tournament.rulesOfficialUseGrok` is on. To open it to all players later: revert the callable to `requirePlayer` and drop the `&& player?.isAdmin` in Layout + the route's `RequireAdmin`.
- **Storage**: the app doesn't use Firebase Storage; `storage.rules` is a deny-all placeholder (defense in depth) wired via `firebase.json`.

## Don't touch lightly

- **Scoring logic** (`functions/src/scoring/`, `functions/src/helpers/`) — thousands of lines of vitest coverage for edge cases (comebacks, dormie, vs-all, ham-and-egg, jekyll-and-hyde, clutch/18th-hole). Keep `cd functions && npm run test:run` green.
- **`computeMatchOnWrite`** — runs on every match write. Perf regressions or write-back loops rack up Cloud Functions charges fast. Preserve the `_computeSig`/`_lastComputed` guards.
- **`firestore.rules`** — misconfiguration either locks players out mid-tournament or exposes the DB. Re-read the security section above before editing.

## Stats reference

**`playerMatchFacts` (per player per closed match)** — references (`playerId`, `matchId`, `roundId`, `tournamentId`, `team`, `format`); outcome (`outcome`, `pointsEarned`); holes (`holesWon/Lost/Halved`, `finalMargin`, `finalThru`, `winningHole`, `holesPlayed`, `hasPostMatchData`, `holePerformance[]`); momentum (`comebackWin`, `blownLead`, `wasNeverBehind`, `leadChanges`); clutch (`decidedOn18`, `won18thHole`); ball/drive usage (`ballsUsed`, `ballsUsedSolo/Shared/SoloWonHole/SoloPush`, `ballUsedOn18`, `drivesUsed`); scoring (`totalGross`, `totalNet`, `strokesVsParGross/Net`, `teamTotalGross`, `teamStrokesVsParGross`, `coursePar`); team-quality (`hamAndEggCount`, `jekyllAndHyde`); context (`playerTier`, `playerHandicap`, `partner*`/`opponent*` ids/tiers/handicaps, `courseId`, `day`, `tournamentYear/Name/Series`); captain flags (`isCaptain`, `isCoCaptain`, `captainVsCaptain`).

**`playerStats/{playerId}/bySeries/{series}` (aggregated)** — `series`; core record (`wins`, `losses`, `halves`, `points`, `matchesPlayed`); `formatBreakdown`; cumulative scoring (`totalGross`, `totalNet`, `holesPlayed`, `strokesVsParGross/Net`, `birdies`, `eagles`, `holesWon/Lost/Halved`); badges (`comebackWins`, `blownLeads`, `neverBehindWins`, `jekyllAndHydes`, `clutchWins`, `hamAndEggs`); team-format (`drivesUsed`, `ballsUsed`, `ballsUsedSolo`); captain (`captainWins/Losses/Halves`, `captainVsCaptainWins/Losses/Halves`); `lastUpdated`.

## Where to look for more

- [README.md](README.md) — product overview + human/dev onboarding.
- [SCORING-LEADERS-IMPLEMENTATION.md](SCORING-LEADERS-IMPLEMENTATION.md) — round-recap scoring-leaders feature.
- `scripts/README.md` — break-glass seeding / auth-linking scripts and the player onboarding workflow.
