import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";
import { formatToPar, toParClass } from "../invitational/helpers";
import { formatTeeTime } from "./data";
import type { PlayerRound } from "./stats";

/** One player's round: date and course on the left, their score on the right. */
export function PlayerRoundRow({ round: { outing, result }, playerId }: { round: PlayerRound; playerId: string }) {
  const live = outing.status === "live";
  const group = outing.groups.find((g) => g.playerIds.includes(playerId));
  const others = outing.players.length - 1;
  const netDiff = result ? result.net - result.par : 0;
  let detail: string;
  if (!result?.thru) detail = group?.teeTime ? `Tee time ${formatTeeTime(group.teeTime)}` : "Not started";
  else if (result.thru < 18) detail = live ? `Thru ${result.thru}` : `${result.thru} holes`;
  else detail = others > 0 ? `With ${others} other${others === 1 ? "" : "s"}` : "Solo round";

  return (
    <Link to={"/rounds/" + outing.id} className="flex items-center gap-3 px-4 py-3">
      <div className="w-11 shrink-0 text-center leading-tight">
        <div className="text-[0.7rem] font-semibold text-muted-foreground">
          {new Date(outing.date + "T12:00:00").toLocaleDateString(undefined, { month: "short" })}
        </div>
        <div className="font-display text-lg font-extrabold">{outing.date.slice(8).replace(/^0/, "")}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{outing.course.name}</div>
        <div className="truncate text-xs text-muted-foreground">
          {live && result?.thru ? <span className="font-semibold text-[var(--brand-secondary)]">Live · </span> : null}
          {detail}
          {result?.birdies ? ` · ${result.birdies} birdie${result.birdies === 1 ? "" : "s"}` : ""}
        </div>
      </div>
      {result?.thru ? (
        <div className="text-right">
          <div className="font-display text-xl font-extrabold leading-none tabular-nums">{result.gross}</div>
          <div className={cn("mt-0.5 text-[0.7rem] font-semibold tabular-nums", toParClass(netDiff))}>net {formatToPar(netDiff)}</div>
        </div>
      ) : (
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      )}
    </Link>
  );
}
