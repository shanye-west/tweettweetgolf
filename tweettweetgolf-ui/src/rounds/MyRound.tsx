import { Link, Navigate } from "react-router-dom";
import { ClipboardPen } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { Empty, PageLoading } from "../invitational/ui";
import { btnPrimaryCls } from "../invitational/helpers";
import { todayIso, useOutings } from "./data";

/** "My card": jump straight to my group's card in today's (or the latest live) round. */
export default function MyRound() {
  const { player, loading: authLoading } = useAuth();
  const { outings, loading } = useOutings();
  if (authLoading || loading) return <PageLoading />;
  if (!player) return <Navigate to="/login" state={{ from: "/play" }} replace />;

  const today = todayIso();
  const mine = outings.filter((o) => o.status === "live" && o.playerIds.includes(player.id));
  const pick = mine.find((o) => o.date === today) ?? mine.find((o) => o.date <= today);
  const group = pick?.groups.find((g) => g.playerIds.includes(player.id));
  if (pick && group) return <Navigate replace to={`/rounds/${pick.id}/card/${group.id}`} />;

  return (
    <div className="px-4 py-8">
      <Empty title="You're not in a live round" icon={<ClipboardPen className="h-6 w-6" />}>
        Start one, or ask whoever set up today's round to add you.
        <div className="mt-4">
          <Link to="/rounds/new" className={btnPrimaryCls}>
            New round
          </Link>
        </div>
      </Empty>
    </div>
  );
}
