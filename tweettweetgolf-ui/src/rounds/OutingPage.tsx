import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Flag, Lock, Pencil, Trash2, Unlock } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { getErrorMessage } from "../api/errors";
import { cn } from "../lib/utils";
import { Empty, PageLoading, Panel, SectionTitle, Segmented } from "../invitational/ui";
import { btnCls, formatToPar, positions, toParClass } from "../invitational/helpers";
import {
  formatDate,
  formatTeeTime,
  groupThru,
  outingsApi,
  outingStandings,
  playerName,
  useOuting,
  useOutingCards,
} from "./data";

export default function OutingPage() {
  const { outingId } = useParams();
  const navigate = useNavigate();
  const { outing, loading, error } = useOuting(outingId);
  const { cards } = useOutingCards(outingId);
  const { player } = useAuth();
  const [mode, setMode] = useState<"net" | "gross">("net");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  if (loading) return <PageLoading />;
  if (!outing)
    return (
      <div className="px-4 py-6">
        <Empty title="Round not found">{error || "It may have been deleted."}</Empty>
      </div>
    );

  const canManage = !!player && (outing.organizerIds.includes(player.id) || !!player.isAdmin);
  const live = outing.status === "live";
  const standings = outingStandings(outing, cards, mode);
  const places = positions(standings.map((r) => (r.thru ? r.total - r.par : null)));
  const myGroup = player ? outing.groups.find((g) => g.playerIds.includes(player.id)) : undefined;

  async function run(action: () => Promise<unknown>) {
    setActionError("");
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setActionError(getErrorMessage(e, "That didn't work"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 py-4">
      <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground">
        <ChevronLeft className="h-4 w-4" /> Rounds
      </Link>
      <div className="mt-1 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold leading-tight text-[var(--brand-primary)]">{outing.name}</h1>
          <p className="text-sm text-muted-foreground">
            {formatDate(outing.date)} · {outing.course.name} · {outing.course.tees}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold uppercase",
            live ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground",
          )}
        >
          {live ? "Live" : "Final"}
        </span>
      </div>

      {myGroup && (
        <Link
          to={`/rounds/${outing.id}/card/${myGroup.id}`}
          className="mt-4 flex items-center justify-between rounded-2xl bg-[var(--brand-primary)] px-4 py-3 font-semibold text-white shadow-sm"
        >
          <span className="flex items-center gap-2">
            <Flag className="h-4 w-4" /> {live ? "Keep score" : "View my card"}
          </span>
          <ChevronRight className="h-5 w-5" />
        </Link>
      )}

      <SectionTitle
        aside={
          <div className="w-32">
            <Segmented
              size="sm"
              label="Leaderboard"
              value={mode}
              onChange={setMode}
              options={[
                { value: "net", label: "Net" },
                { value: "gross", label: "Gross" },
              ]}
            />
          </div>
        }
      >
        LEADERBOARD
      </SectionTitle>
      <Panel>
        <ol className="divide-y divide-border/60">
          {standings.map((r, i) => {
            const diff = r.total - r.par;
            return (
              <li key={r.id} className={cn("flex items-center gap-3 px-4 py-2.5", r.id === player?.id && "bg-primary/5")}>
                <span className="w-7 shrink-0 text-sm font-bold tabular-nums text-muted-foreground">{places[i]}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{playerName(outing, r.id)}</span>
                <span className="w-14 shrink-0 text-right text-xs text-muted-foreground">
                  {r.thru === 0 ? "—" : r.thru === 18 ? "F" : "thru " + r.thru}
                </span>
                <span className={cn("w-10 shrink-0 text-right font-bold tabular-nums", r.thru ? toParClass(diff) : "text-muted-foreground")}>
                  {r.thru ? formatToPar(diff) : ""}
                </span>
                <span className="w-8 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{r.thru ? r.total : ""}</span>
              </li>
            );
          })}
        </ol>
      </Panel>

      <SectionTitle>TEE TIMES</SectionTitle>
      <div className="space-y-2">
        {outing.groups.map((g) => {
          const thru = groupThru(g, cards);
          return (
            <Link
              key={g.id}
              to={`/rounds/${outing.id}/card/${g.id}`}
              className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 shadow-sm"
            >
              <div className="w-16 shrink-0 text-center">
                <div className="text-sm font-bold tabular-nums">{g.teeTime ? formatTeeTime(g.teeTime) : "—"}</div>
                <div className="text-[0.65rem] uppercase text-muted-foreground">{thru ? (thru === 18 ? "Done" : "thru " + thru) : "Not started"}</div>
              </div>
              <div className="min-w-0 flex-1 text-sm">{g.playerIds.map((id) => playerName(outing, id)).join(", ")}</div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          );
        })}
      </div>

      {canManage && (
        <>
          <SectionTitle>ORGANIZER</SectionTitle>
          {actionError && <p role="alert" className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p>}
          <div className="grid grid-cols-2 gap-2">
            {live && (
              <Link to={`/rounds/${outing.id}/edit`} className={btnCls}>
                <Pencil className="h-4 w-4" /> Edit groups
              </Link>
            )}
            <button
              className={btnCls}
              disabled={busy}
              onClick={() => {
                const next = live ? "final" : "live";
                if (live && !confirm("Finalize this round? Scores lock until it's reopened.")) return;
                void run(() => outingsApi.setOutingStatus({ outingId: outing.id, revision: outing.revision, status: next }));
              }}
            >
              {live ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              {live ? "Finalize" : "Reopen"}
            </button>
            <button
              className={cn(btnCls, "text-red-700")}
              disabled={busy}
              onClick={() => {
                if (!confirm(`Delete "${outing.name}" and every score in it? This can't be undone.`)) return;
                void run(async () => {
                  await outingsApi.deleteOuting({ outingId: outing.id });
                  navigate("/", { replace: true });
                });
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>
        </>
      )}
    </div>
  );
}
