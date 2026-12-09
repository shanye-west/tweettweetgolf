/**
 * Keeps `outings/{id}.results` current for the activity feed.
 *
 * Fires on every hole-card write and recomputes only that card's group (about
 * 18 reads), then patches just those players' `results.<playerId>` fields.
 * Each run reads the latest cards, so out-of-order runs still converge on the
 * current state. Uses update(), so a card deleted along with its outing never
 * recreates the outing doc.
 */
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { groupResults, type Outing, type OutingCard } from "./model.js";
import { notify } from "../messaging/notify.js";
import { newUnderParScores, toParLabel, underParTitle } from "./notifications.js";

export const onOutingCardWrite = onDocumentWritten("outings/{outingId}/cards/{cardId}", async (event) => {
  const card = (event.data?.after.data() ?? event.data?.before.data()) as OutingCard | undefined;
  if (!card?.group) return;
  const db = getFirestore();
  const ref = db.collection("outings").doc(event.params.outingId);

  const [outingSnap, cardsSnap] = await Promise.all([
    ref.get(),
    ref.collection("cards").where("group", "==", card.group).get(),
  ]);
  if (!outingSnap.exists) return;
  const outing = outingSnap.data() as Outing;
  const results = groupResults(
    outing,
    card.group,
    cardsSnap.docs.map((d) => d.data() as OutingCard)
  );
  const ids = Object.keys(results);
  if (ids.length === 0) return;

  // update(field, value, field, value, ...) with FieldPaths so ids are never
  // parsed as dotted paths.
  const rest: unknown[] = [];
  for (const id of ids) rest.push(new FieldPath("results", id), results[id]);
  try {
    await ref.update("resultsUpdatedAt", FieldValue.serverTimestamp(), ...rest);
  } catch (e) {
    // NOT_FOUND: the outing was deleted between the read and the write.
    if ((e as { code?: number }).code !== 5) throw e;
    logger.info("onOutingCardWrite: outing gone", { outingId: event.params.outingId });
    return;
  }

  // Live birdie-or-better alerts to everyone else in the round. Best-effort:
  // a messaging failure must not fail (and retry) the results update.
  if (outing.status !== "live") return;
  const alerts = newUnderParScores(
    outing,
    event.data?.before.data() as OutingCard | undefined,
    event.data?.after.data() as OutingCard | undefined
  );
  for (const alert of alerts) {
    try {
      const name = outing.players.find((p) => p.id === alert.playerId)?.name ?? "Someone";
      const r = results[alert.playerId];
      await notify(
        outing.playerIds.filter((id) => id !== alert.playerId),
        {
          category: "birdieAlert",
          title: underParTitle(name, alert),
          body: `${outing.name} · ${r ? `${toParLabel(r.gross, r.par)} thru ${r.thru}` : `par ${alert.par}`}`,
          link: `/rounds/${event.params.outingId}`,
        }
      );
    } catch (e) {
      logger.error("onOutingCardWrite: birdie alert failed", e);
    }
  }
});
