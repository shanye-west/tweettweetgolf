import { Link, Navigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { Empty, PageLoading, Panel, SectionTitle } from "../invitational/ui";
import { btnPrimaryCls } from "../invitational/helpers";
import { PlayerRoundRow } from "./PlayerRoundRow";
import { todayIso, useOutings } from "./data";
import { playerRounds, type PlayerRound } from "./stats";

function Section({ title, rounds, playerId }: { title: string; rounds: PlayerRound[]; playerId: string }) {
  if (!rounds.length) return null;
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <Panel>
        <ul className="divide-y divide-border/60">
          {rounds.map((r) => (
            <li key={r.outing.id}>
              <PlayerRoundRow round={r} playerId={playerId} />
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

/** /rounds — your rounds: what's on now, what's coming, and your history. */
export default function MyRounds() {
  const { player, loading: authLoading } = useAuth();
  const { outings, loading } = useOutings();
  if (authLoading || loading) return <PageLoading />;
  if (!player) return <Navigate to="/login" state={{ from: "/rounds" }} replace />;

  const today = todayIso();
  const mine = playerRounds(outings, player.id);
  const now = mine.filter((r) => r.outing.status === "live" && r.outing.date <= today);
  const upcoming = mine.filter((r) => r.outing.date > today).reverse();
  const history = mine.filter((r) => !now.includes(r) && !upcoming.includes(r));

  return (
    <div className="px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-extrabold text-[var(--brand-primary)]">Your rounds</h1>
        <Link to="/rounds/new" className={btnPrimaryCls + " py-2"}>
          <Plus className="h-4 w-4" /> New round
        </Link>
      </div>
      {mine.length === 0 ? (
        <div className="mt-4">
          <Empty title="No rounds yet">Start one, or ask whoever sets up the next game to add you.</Empty>
        </div>
      ) : (
        <>
          <Section title="Playing now" rounds={now} playerId={player.id} />
          <Section title="Upcoming" rounds={upcoming} playerId={player.id} />
          <Section title="History" rounds={history} playerId={player.id} />
        </>
      )}
    </div>
  );
}
