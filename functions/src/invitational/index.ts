// The Pig & Pin deployment contains the Invitational and its shared admin tools.
import { initializeApp } from "firebase-admin/app";
initializeApp();

export { manageInvitational } from "./manage.js";
export {
  createPlayer,
  updatePlayerInfo,
  getPlayerPrivate,
  linkAuthToPlayer,
  setPlayerAdmin,
  deletePlayer,
} from "../callables/adminOps.js";
export { upsertCourse, deleteCourse } from "../callables/courseOps.js";
