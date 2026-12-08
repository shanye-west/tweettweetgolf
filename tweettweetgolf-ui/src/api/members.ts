/**
 * Typed wrappers for the self-service membership callables
 * (functions/src/callables/memberOps.ts).
 */
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase";

function call<Req, Res>(name: string) {
  return async (data: Req): Promise<Res> =>
    (await httpsCallable<Req, Res>(functions, name)(data)).data;
}

export interface JoinClubRequest {
  inviteCode: string;
  displayName: string;
  handicapIndex?: number | null;
}
export interface JoinClubResult {
  success: boolean;
  playerId: string;
  alreadyMember: boolean;
}
export interface UpdateMyProfileRequest {
  displayName?: string;
  /** null clears it. */
  handicapIndex?: number | null;
  /** "" clears it. */
  ghinNumber?: string;
}
export interface HandicapUpdate {
  playerId: string;
  handicapIndex: number | null;
}

type Ok = { success: boolean };

export const membersApi = {
  joinClub: call<JoinClubRequest, JoinClubResult>("joinClub"),
  getMyProfile: call<Record<string, never>, { ghinNumber: string | null }>("getMyProfile"),
  updateMyProfile: call<UpdateMyProfileRequest, Ok & { playerId: string }>("updateMyProfile"),
  // Admin
  setPlayerHandicaps: call<{ updates: HandicapUpdate[] }, Ok & { updated: number }>("setPlayerHandicaps"),
  getClubConfig: call<Record<string, never>, { inviteCode: string | null }>("getClubConfig"),
  setClubInviteCode: call<{ inviteCode: string }, Ok & { inviteCode: string }>("setClubInviteCode"),
};

/**
 * Parse a handicap index typed by a person: "12.4", "+2.1" (plus handicap →
 * -2.1), "" → null. Returns undefined when it isn't a valid index.
 */
export function parseIndexInput(raw: string): number | null | undefined {
  const v = raw.trim();
  if (v === "") return null;
  const plus = v.startsWith("+");
  const n = Number(plus ? v.slice(1) : v);
  if (!Number.isFinite(n)) return undefined;
  const index = Math.round((plus ? -n : n) * 10) / 10;
  return index >= -10 && index <= 54 ? index : undefined;
}

/** Display an index the golf way: plus handicaps shown as "+2.1". */
export function formatIndex(index: number | null | undefined): string {
  if (index == null) return "—";
  return index < 0 ? `+${Math.abs(index).toFixed(1)}` : index.toFixed(1);
}
