// Deployed entry point for Tweet Tweet Golf (functions/package.json "main").
// Everything live is re-exported from here: the Invitational, the shared
// player/course admin tools, and the friends-app features as they land.
// The old Cup engine (src/index.ts) is intentionally NOT exported.
import { initializeApp } from "firebase-admin/app";
initializeApp();

export { manageInvitational } from "../invitational/manage.js";
export {
  createPlayer,
  updatePlayerInfo,
  getPlayerPrivate,
  linkAuthToPlayer,
  setPlayerAdmin,
  deletePlayer,
} from "../callables/adminOps.js";
export { upsertCourse, deleteCourse } from "../callables/courseOps.js";
export {
  joinClub,
  getMyProfile,
  updateMyProfile,
  setPlayerHandicaps,
} from "../callables/memberOps.js";
export { saveOuting, setOutingStatus, deleteOuting, overrideOutingScore } from "../callables/outingOps.js";
export { onOutingCardWrite } from "../outings/resultsTrigger.js";
export {
  registerPushToken,
  unregisterPushToken,
  setNotificationPrefs,
  sendTestPush,
} from "../callables/pushOps.js";
