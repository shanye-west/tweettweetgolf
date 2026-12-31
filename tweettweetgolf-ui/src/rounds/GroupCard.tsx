import { useCallback, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { doc, FieldPath, updateDoc } from "firebase/firestore";
import { AlertTriangle, ChevronLeft, CloudUpload, Eye, Lock, MapPin } from "lucide-react";
import { db } from "../firebase";
import { useAuth } from "../contexts/AuthContext";
import { useDebouncedSave } from "../hooks/useDebouncedSave";
import { useVisibilityFlush } from "../hooks/useVisibilityFlush";
import { SaveStatusIndicator } from "../components/SaveStatusIndicator";
import { PlayerScoreRow } from "../components/match/PlayerScoreRow";
import { ScorecardTableHeader } from "../components/match/ScorecardTableHeader";
import { cn } from "../lib/utils";
import { gpsCourseId, openCourseGps, useCourseGpsAvailable, useShotRound } from "../courseGps";
import { Empty, PageLoading, Segmented } from "../invitational/ui";
import { formatToPar } from "../invitational/helpers";
import {
  cardId,
  formatTeeTime,
  holeStrokes,
  outingsApi,
  sortedHoles,
  todayIso,
  useOuting,
  useOutingCards,
  courseHandicap,
  type OutingCard,
  type OutingGroup,
  type OutingWithId,
} from "./data";

const ROW_COLORS = ["#1d5a22", "#a10a08", "#1e40af", "#92400e"];

function sum(values: (number | null)[]) {
  const played = values.filter((v): v is number => v !== null);
  return played.length ? played.reduce((a, b) => a + b, 0) : null;
}

/** An 18-hole card for one group: a row per player, gross entry or net view. */
function GroupGrid({
  outing,
  group,
  cards,
  editable,
  netView,
  erroredHoles,
  onChange,
}: {
  outing: OutingWithId;
  group: OutingGroup;
  cards: Map<number, OutingCard>;
  editable: boolean;
  netView: boolean;
  erroredHoles: Set<string>;
  onChange: (hole: number, playerId: string, value: number | null) => void;
}) {
  const holes = sortedHoles(outing.course).map((h) => ({ ...h, num: h.number, k: String(h.number), input: {} }));
  const pars = holes.map((h) => h.par);
  return (
    <div className="card overflow-hidden p-0">
      <div role="region" aria-label="Scrollable 18-hole scorecard" tabIndex={0} className="overflow-x-auto">
        <table className="w-max min-w-full border-collapse text-center text-sm tabular-nums">
          <caption className="sr-only">{netView ? "Net" : "Gross"} scores</caption>
          <ScorecardTableHeader
            holes={holes}
            closingHole={null}
            tSeries="tweettweetgolf"
            courseTees={outing.course.tees}
            showYardage={false}
            totals={{ parOut: sum(pars.slice(0, 9))!, parIn: sum(pars.slice(9))!, parTotal: sum(pars)! }}
          />
          <tbody>
            {group.playerIds.map((id, pIdx) => {
              const player = outing.players.find((p) => p.id === id);
              const rows = holes.map((h) => {
                const gross = cards.get(h.num)?.gross[id] ?? null;
                const allowance = holeStrokes(player, outing.course, h.hcpIndex);
                return { gross, allowance, net: gross === null ? null : gross - allowance };
              });
              const scores = rows.map((r) => (netView ? r.net : r.gross));
              const ch = courseHandicap(player?.index ?? null, outing.course);
              const name = player?.name ?? id;
              return (
                <PlayerScoreRow
                  key={id}
                  pIdx={pIdx}
                  label={
                    <span className="block max-w-32 whitespace-normal leading-tight">
                      {name}
                      <span className="block text-[0.65rem] font-normal text-muted-foreground">
                        {ch === null ? "no hcp" : "CH " + (ch < 0 ? "+" + -ch : ch)}
                      </span>
                    </span>
                  }
                  color={ROW_COLORS[pIdx % ROW_COLORS.length]}
                  holes={holes}
                  isLastOfTeam={pIdx === group.playerIds.length - 1}
                  trackDrives={false}
                  scoreLabel={name + (netView ? " net" : " gross")}
                  allowCustomScore
                  getCellValue={(key) => scores[Number(key) - 1] ?? ""}
                  isHoleLocked={(hole) => netView || !editable || !cards.has(hole)}
                  hasStroke={(i) => rows[i].allowance}
                  getDriveValue={() => null}
                  hasSkinWin={() => false}
                  getLowScoreStatus={() => null}
                  erroredKeys={erroredHoles}
                  onCellChange={(key, score) => onChange(Number(key), id, score)}
                  outTotal={sum(scores.slice(0, 9))}
                  inTotal={sum(scores.slice(9))}
                  totalScore={sum(scores)}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Banner({ tone, Icon, children }: { tone: string; Icon: typeof Eye; children: React.ReactNode }) {
  return (
    <div role="status" className={cn("mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium", tone)}>
      <Icon className="h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export default function GroupCard() {
  const { outingId, groupId } = useParams();
  const { outing, loading, error } = useOuting(outingId);
  const { cards, pending, error: readError } = useOutingCards(outingId);
  const { user, player } = useAuth();
  const [netView, setNetView] = useState(false);
  const [writeError, setWriteError] = useState("");
  const gpsAvailable = useCourseGpsAvailable();

  const group = outing?.groups.find((g) => g.id === groupId);
  const byHole = useMemo(
    () => new Map(cards.filter((c) => c.group === groupId).map((c) => [c.hole, c])),
    [cards, groupId],
  );
  const authorized = !!user && [...byHole.values()].some((c) => c.authorizedUids.includes(user.uid));
  const live = outing?.status === "live";
  const viaOverride = !authorized && !!player?.isAdmin;
  const editable = live && (authorized || viaOverride);

  // Each (hole, player) is its own debounce key so editing one score never
  // delays another. A direct card write is durable on-device the moment it's
  // issued (Firestore's offline queue), so a 0ms debounce is enough — the hook
  // is here for its save status, error retry and flush-on-background.
  const saveFn = useCallback(
    async (key: string, value: number | null) => {
      if (!outingId || !groupId) return;
      const [hole, playerId] = key.split("|");
      if (viaOverride) {
        await outingsApi.overrideOutingScore({ outingId, groupId, hole: Number(hole), playerId, value });
      } else {
        await updateDoc(doc(db, "outings", outingId, "cards", cardId(groupId, Number(hole))), new FieldPath("gross", playerId), value);
      }
    },
    [outingId, groupId, viaOverride],
  );
  const { debouncedSave, flushAll, saveStatus, erroredKeys } = useDebouncedSave<number | null>(saveFn, 0);
  useVisibilityFlush(flushAll);
  const erroredHoles = useMemo(() => new Set([...erroredKeys].map((k) => k.split("|")[0])), [erroredKeys]);

  const gpsCourse = gpsAvailable && outing ? gpsCourseId(outing.course.name) : null;
  // My own shots, when I'm playing in this group.
  const shotRound = outing && player && group?.playerIds.includes(player.id) ? { roundId: outing.id, playerId: player.id } : null;
  const playing = live && outing?.date === todayIso();
  const myScores: Record<string, number> = {};
  if (shotRound) for (const [hole, c] of byHole) if (c.gross[shotRound.playerId] != null) myScores[hole] = c.gross[shotRound.playerId]!;
  useShotRound(playing ? gpsCourse : null, shotRound, myScores);

  if (loading) return <PageLoading />;
  if (!outing || !group)
    return (
      <div className="px-4 py-6">
        <Empty title="Scorecard unavailable">{error || "This group isn't in the round."}</Empty>
      </div>
    );

  // Running total to par for the group header line.
  const holesByNum = new Map(outing.course.holes.map((h) => [h.number, h]));
  const toPar = (id: string) => {
    let diff = 0,
      thru = 0;
    for (const [n, c] of byHole) {
      const g = c.gross[id];
      if (g == null) continue;
      diff += g - holesByNum.get(n)!.par;
      thru++;
    }
    return thru ? formatToPar(diff) + " thru " + thru : "";
  };

  const err = readError || writeError || (erroredKeys.size ? "Some scores didn't save — tap them to retry." : "");

  return (
    <div className="py-4">
      <div className="px-4">
        <div className="flex items-center justify-between gap-3">
          <Link to={"/rounds/" + outing.id} className="inline-flex min-w-0 items-center gap-1 text-sm font-medium text-muted-foreground">
            <ChevronLeft className="h-4 w-4 shrink-0" /> <span className="truncate">{outing.name}</span>
          </Link>
          {gpsCourse && (
            <div className="flex shrink-0 gap-2">
              {shotRound && (
                <button
                  type="button"
                  onClick={() => void openCourseGps(gpsCourse, { ...shotRound, shots: true, playing, scores: myScores })}
                  aria-label="Review my shots"
                  className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold shadow-sm"
                >
                  Shots
                </button>
              )}
              <button
                type="button"
                onClick={() => void openCourseGps(gpsCourse, playing && shotRound ? { ...shotRound, scores: myScores } : {})}
                aria-label="Open Course GPS"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--brand-secondary)] px-4 text-sm font-semibold text-white shadow-sm"
              >
                <MapPin className="h-4 w-4" /> GPS
              </button>
            </div>
          )}
        </div>
        <div className="mt-1 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold leading-tight text-[var(--brand-primary)]">
              {group.teeTime ? formatTeeTime(group.teeTime) : "Group " + group.id.slice(1)}
            </h1>
            <p className="truncate text-sm text-muted-foreground">
              {outing.course.name} · {outing.course.tees}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <div className="w-36">
              <Segmented
                size="sm"
                label="Scores shown"
                value={netView ? "net" : "gross"}
                onChange={(v) => setNetView(v === "net")}
                options={[
                  { value: "gross", label: "Gross" },
                  { value: "net", label: "Net" },
                ]}
              />
            </div>
            <SaveStatusIndicator status={saveStatus} />
          </div>
        </div>
        {err ? (
          <Banner tone="bg-red-50 text-red-800 border-red-200" Icon={AlertTriangle}>{err}</Banner>
        ) : !live ? (
          <Banner tone="bg-muted text-muted-foreground border-border" Icon={Lock}>This round is final — scores are locked</Banner>
        ) : pending ? (
          <Banner tone="bg-amber-50 text-amber-800 border-amber-200" Icon={CloudUpload}>Saved on this phone — syncing when you have signal</Banner>
        ) : !editable ? (
          <Banner tone="bg-muted text-muted-foreground border-border" Icon={Eye}>View only — only this group and the organizer keep score</Banner>
        ) : viaOverride ? (
          <Banner tone="bg-amber-50 text-amber-800 border-amber-200" Icon={AlertTriangle}>Admin correction — needs a connection</Banner>
        ) : netView ? (
          <Banner tone="bg-muted text-muted-foreground border-border" Icon={Eye}>Showing net — switch to Gross to enter scores</Banner>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {group.playerIds.map((id) => {
            const line = toPar(id);
            return line ? (
              <span key={id}>
                <span className="font-semibold text-foreground">{outing.players.find((p) => p.id === id)?.name}</span> {line}
              </span>
            ) : null;
          })}
        </div>
      </div>

      <div className="mt-3 px-2">
        <GroupGrid
          outing={outing}
          group={group}
          cards={byHole}
          editable={editable}
          netView={netView}
          erroredHoles={erroredHoles}
          onChange={(hole, playerId, value) => {
            setWriteError("");
            if (value !== null && (!Number.isInteger(value) || value < 1 || value > 20)) {
              setWriteError("Scores must be 1-20.");
              return;
            }
            debouncedSave(hole + "|" + playerId, value);
          }}
        />
      </div>
    </div>
  );
}
