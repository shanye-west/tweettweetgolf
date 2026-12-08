import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { Button } from "../components/ui/button";
import { inputClass } from "../components/admin/inputStyles";
import { Panel, PageLoading, SectionTitle } from "../invitational/ui";
import { formatIndex, membersApi, parseIndexInput } from "../api/members";
import { getErrorMessage } from "../api/errors";
import { toDateOrNull } from "../utils";
import type { PlayerDoc } from "../types";

/** Your own profile: name, handicap index and GHIN number. */
export default function Profile() {
  const { user, player, loading } = useAuth();
  if (loading) return <PageLoading />;
  if (!user || !player) return <Navigate to="/login" state={{ from: "/profile" }} replace />;
  // Keyed so the form re-seeds if a different player signs in.
  return <ProfileForm key={player.id} player={player} email={user.email} />;
}

function ProfileForm({ player, email }: { player: PlayerDoc; email: string | null }) {
  const { refreshPlayer, logout } = useAuth();
  const [name, setName] = useState(player.displayName ?? "");
  const [index, setIndex] = useState(player.handicapIndex == null ? "" : formatIndex(player.handicapIndex));
  const [ghin, setGhin] = useState("");
  const [loadedGhin, setLoadedGhin] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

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
    setSaved(false);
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
      setSaved(true);
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't save your profile"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 pb-8">
      <SectionTitle>My profile</SectionTitle>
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
          {saved && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Saved.</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </form>
      </Panel>
      <p className="mt-4 text-center text-xs text-muted-foreground">Signed in as {email}</p>
      <Button
        type="button"
        variant="ghost"
        className="mt-2 w-full"
        onClick={() => {
          if (confirm("Sign out? You'll need to sign back in to enter scores.")) void logout();
        }}
      >
        Sign out
      </Button>
    </div>
  );
}
