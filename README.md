# Tweet Tweet Golf

A mobile scorecard and live leaderboard for two days of two-man best ball. Each player records a gross score per hole. Individual gross and net standings span both days. Each pair competes for a separate net best-ball prize each day. Every par 3 has a closest-to-the-pin contest.

## Running an event

1. Sign in at `/login` and open **Admin**. Use **Player directory** to add players and link their Firebase Authentication accounts. Add each rated tee set and its 18 holes to **Course library**.
2. Create an event, enter its start time in your local timezone, and select the entrants and their handicap indexes. The displayed order splits the field into equal halves. Use **Move up** to resolve a tie at the cutoff, then freeze the field.
3. Draw partners offline. Record one Tier B partner for each Tier A player. Save a private draft or publish all pairs together within 48 hours of the start.
4. Select each day’s course, arrange pairs into scoring groups, and set optional local tee times. Once scoring starts, the schedule and course snapshot are fixed.
5. A linked member of a foursome can open its card, save gross scores for all four players and post pin distances. Open the app and scorecard online before going out of coverage. Saved player edits queue on the device and sync on reconnect. Admins can correct entries from the same card while the day is open.
6. Lock each day after reviewing the cards. In **Official awards**, select the winners and save. Reopening a day clears the decisions that depend on it. Calculated standings always reflect the card.

## Local development

Use Node 22. Run `npm ci` in `tweettweetgolf-ui`, `functions`, and `scripts`. The default web configuration points to Firebase project `tweettweetgolfapp`.

For local-only development with Java 21 and the Firebase CLI, run `npm --prefix functions run serve` and, in another terminal, `VITE_USE_EMULATORS=true npm --prefix tweettweetgolf-ui run dev`. Open localhost on port 5174. The local app uses the `demo-tweettweetgolf-invitational` project.

## Validation and deployment

From the repository root:

```sh
npm --prefix functions run build
npm --prefix functions run test:run
npm --prefix tweettweetgolf-ui run build
npm --prefix tweettweetgolf-ui run test:run
firebase emulators:exec --only firestore --project demo-tweettweetgolf-invitational "node --test scripts/tests/invitational.test.cjs"
firebase deploy --only firestore --project tweettweetgolfapp
firebase deploy --only functions,hosting --project tweettweetgolfapp
```

The Functions entry point is `functions/src/app/index.ts`. It exports event management, self-service membership (invite-code signup, profile, handicaps), account linking, and shared player and course administration. Public event data and scorecards live in `invitationals`. Firebase predeploy hooks check the target project.
