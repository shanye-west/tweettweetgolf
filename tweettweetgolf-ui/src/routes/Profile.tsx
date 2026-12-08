import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { Button } from "../components/ui/button";
import { inputClass } from "../components/admin/inputStyles";
import { Panel, PageLoading } from "../invitational/ui";
import { formatIndex, membersApi, parseIndexInput } from "../api/members";
import { getErrorMessage } from "../api/errors";
import { toDateOrNull } from "../utils";
import type { PlayerDoc } from "../types";

/** /me/edit — your name, handicap index and GHIN number. */
export default function Profile() {
  const { user, player, loading } = useAuth();
  if (loading) return <PageLoading />;
  if (!user || !player) return <Navigate to="/login" state={{ from: "/me/edit" }} replace />;
  // Keyed so the form re-seeds if a different player signs in.
  return <ProfileForm key={player.id} player={player} />;
}

function ProfileForm({ player }: { player: PlayerDoc }) {
  const { refreshPlayer } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(player.displayName ?? "");
  const [index, setIndex] = useState(player.handicapIndex == null ? "" : formatIndex(player.handicapIndex));
  const [ghin, setGhin] = useState("");
  const [loadedGhin, setLoadedGhin] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    membersApi
      .getMyProfile({})
      .then((p) => {
        setLoadedGhin(p.ghinNumber ?? "");
        setGhin(p.ghinNumber ?? "");
      })
      .catch(() => setLoadedGhin("")); // offline: GHIN is optional, don't block the page
  }, []);

  const updated = toDateOrNull(player.handicapUpdatedAt);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = parseIndexInput(index);
    if (parsed === undefined) {
      setError("Handicap index should look like 12.4 (or +1.2 for a plus handicap).");
      return;
    }
    setBusy(true);
    try {
      await membersApi.updateMyProfile({
        displayName: name,
        ...(parsed !== (player.handicapIndex ?? null) ? { handicapIndex: parsed } : {}),
        ...(loadedGhin !== null && ghin.trim() !== loadedGhin ? { ghinNumber: ghin.trim() } : {}),
      });
      setLoadedGhin(ghin.trim());
      await refreshPlayer();
      navigate("/me");
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't save your profile"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-4">
      <Link to="/me" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground">
        <ChevronLeft className="h-4 w-4" /> Me
      </Link>
      <h1 className="mb-4 mt-1 font-display text-2xl font-extrabold text-[var(--brand-primary)]">Edit profile</h1>
      <Panel className="p-5">
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="name" className="block text-sm font-medium">Name</label>
            <input id="name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="index" className="block text-sm font-medium">Handicap index</label>
            <input
              id="index"
              className={inputClass}
              value={index}
              onChange={(e) => setIndex(e.target.value)}
              inputMode="decimal"
              placeholder="e.g. 12.4"
            />
            <p className="text-xs text-muted-foreground">
              Use +1.2 for a plus handicap. Each round uses the index you have when it starts.
              {updated && <> Last updated {updated.toLocaleDateString()}.</>}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ghin" className="block text-sm font-medium">GHIN number (optional)</label>
            <input
              id="ghin"
              className={inputClass}
              value={ghin}
              onChange={(e) => setGhin(e.target.value)}
              inputMode="numeric"
              disabled={loadedGhin === null}
            />
            <p className="text-xs text-muted-foreground">Private — only you and admins can see it.</p>
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Saving…" : "Save changes"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
