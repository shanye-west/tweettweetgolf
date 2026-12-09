import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { usePushNotifications } from "../hooks/usePushNotifications";
import { useInstallPrompt } from "../hooks/useInstallPrompt";
import { InstallGuideModal } from "../components/InstallGuideModal";
import { Switch } from "../components/ui/switch";
import { Button } from "../components/ui/button";
import { PageLoading, Panel, SectionTitle } from "../invitational/ui";
import type { NotificationCategory, NotificationPrefs } from "../types";

type RoundCategory = "roundInvite" | "roundFinal" | "friendRound" | "birdieAlert";

/** Mirror of the server defaults (functions/src/messaging/notify.ts). All on. */
const DEFAULTS: Record<RoundCategory, boolean> = {
  roundInvite: true,
  roundFinal: true,
  friendRound: true,
  birdieAlert: true,
};

const CATEGORIES: { key: RoundCategory; label: string; description: string }[] = [
  { key: "roundInvite", label: "Added to a round", description: "When someone puts you in a round." },
  { key: "birdieAlert", label: "Birdie alerts", description: "Birdies and better from others in a round you're playing." },
  { key: "roundFinal", label: "Your round results", description: "Your score and the low gross and net when your round is final." },
  { key: "friendRound", label: "Friends' rounds", description: "When friends finish a round you weren't in." },
];

const setNotificationPrefs = httpsCallable<{ prefs: NotificationPrefs }, { success: boolean }>(functions, "setNotificationPrefs");
const sendTestPush = httpsCallable<void, { accepted: number; failed: number; errors: string[] }>(functions, "sendTestPush");

function Row({ label, description, checked, onChange, disabled }: {
  label: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex-1">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{description}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} />
    </div>
  );
}

/** /me/notifications: push on this device, plus which round events to get. */
export default function NotificationsPage() {
  const { user, player, loading } = useAuth();
  const { showToast } = useToast();
  const { pushOn, busy, pushUnsupported, toggle: togglePush } = usePushNotifications();
  const { guideOpen, closeGuide } = useInstallPrompt();
  const [prefs, setPrefs] = useState<Record<RoundCategory, boolean> | null>(null);
  const [testing, setTesting] = useState(false);
  const playerId = player?.id;

  // Read the player doc itself: the auth context's copy goes stale after a save.
  useEffect(() => {
    if (!playerId) return;
    let cancelled = false;
    getDoc(doc(db, "players", playerId))
      .then((snap) => {
        if (!cancelled) setPrefs({ ...DEFAULTS, ...((snap.data()?.notificationPrefs ?? {}) as NotificationPrefs) });
      })
      .catch(() => {
        if (!cancelled) setPrefs({ ...DEFAULTS });
      });
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  if (loading) return <PageLoading />;
  if (!user || !player) return <Navigate to="/login" state={{ from: "/me/notifications" }} replace />;

  const toggle = (key: NotificationCategory & RoundCategory) => {
    if (!prefs) return;
    if (!navigator.onLine) {
      showToast({ message: "You're offline. Settings need a connection.", variant: "error" });
      return;
    }
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setNotificationPrefs({ prefs: next }).catch(() => {
      setPrefs(prefs);
      showToast({ message: "Couldn't save that. Try again.", variant: "error" });
    });
  };

  const test = async () => {
    setTesting(true);
    try {
      const { data } = await sendTestPush();
      showToast({
        message: data.accepted ? "Test sent. It arrives in about 10 seconds." : `Test failed: ${data.errors.join(", ") || "no devices"}`,
        variant: data.accepted ? "info" : "error",
      });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : "Test failed.", variant: "error" });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="px-4 pb-4">
      <SectionTitle>This device</SectionTitle>
      <Panel>
        {pushUnsupported ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">This browser can't receive notifications.</p>
        ) : (
          <Row
            label="Push notifications"
            description={pushOn ? "On for this device." : "Off for this device."}
            checked={pushOn}
            onChange={() => void togglePush()}
            disabled={busy}
          />
        )}
      </Panel>

      <SectionTitle>Notify me about</SectionTitle>
      <Panel>
        {prefs ? (
          <div className="divide-y divide-border/60">
            {CATEGORIES.map((c) => (
              <Row key={c.key} label={c.label} description={c.description} checked={prefs[c.key]} onChange={() => toggle(c.key)} />
            ))}
          </div>
        ) : (
          <div className="h-40 animate-pulse bg-muted" />
        )}
      </Panel>

      {player.isAdmin && pushOn && (
        <Button type="button" variant="outline" className="mt-4 w-full" disabled={testing} onClick={() => void test()}>
          {testing ? "Sending…" : "Send me a test notification"}
        </Button>
      )}
      <InstallGuideModal isOpen={guideOpen} onClose={closeGuide} />
    </div>
  );
}
