import { Suspense, useEffect } from "react";
import { refreshPushRegistration } from "../messaging";
import { Link, Outlet, useLocation } from "react-router-dom";
import { BrandMark, Wordmark } from "../components/BrandMark";
import { Flag, History, House, LogIn, UserRound, Users, WifiOff } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useOnlineStatusWithHistory } from "../hooks/useOnlineStatus";
import PullToRefresh from "../components/PullToRefresh";
import { useToast } from "../contexts/ToastContext";
import { FLUSH_SAVES_EVENT } from "../hooks/useVisibilityFlush";
import { waitForPendingWrites } from "firebase/firestore";
import { db } from "../firebase";
import { PageLoading } from "./ui";
import "./style.css";

/**
 * Pull-to-refresh: pick up a new app version, let queued score writes reach
 * the server (capped wait), then reload. Standings are already live, so this
 * is mainly for app updates and recovering a stalled connection.
 */
async function refreshApp() {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((regs ?? []).map((r) => r.update().catch(() => {})));
  } catch {
    /* no service worker (dev / unsupported browser) */
  }
  window.dispatchEvent(new Event(FLUSH_SAVES_EVENT));
  await Promise.race([
    waitForPendingWrites(db).catch(() => {}),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
  window.location.reload();
}

type Section = "home" | "rounds" | "play" | "friends" | "me";
type Tab = { id: Section; to: string; label: string; Icon: typeof House };

/** Everything is from your point of view: your feed, rounds, card, friends, profile. */
const TABS: Tab[] = [
  { id: "home", to: "/", label: "Home", Icon: House },
  { id: "rounds", to: "/rounds", label: "Rounds", Icon: History },
  { id: "play", to: "/play", label: "Play", Icon: Flag },
  { id: "friends", to: "/friends", label: "Friends", Icon: Users },
  { id: "me", to: "/me", label: "Me", Icon: UserRound },
];

function sectionOf(pathname: string): Section {
  if (pathname === "/play" || /^\/rounds\/[^/]+\/card\//.test(pathname)) return "play";
  if (pathname.startsWith("/rounds")) return "rounds";
  if (pathname.startsWith("/friends")) return "friends";
  if (pathname.startsWith("/me")) return "me";
  return "home";
}

export default function Shell() {
  const { player, user, loading } = useAuth();
  const { isOnline } = useOnlineStatusWithHistory();
  const { pathname } = useLocation();
  const { showToast } = useToast();
  // With no signal a reload can't fetch anything new and risks a blank screen,
  // so offline we only reassure — scores are already saved on the phone.
  const onRefresh = () => {
    if (!navigator.onLine) {
      showToast({ variant: "info", message: "You’re offline — scores are saved on this phone and will sync." });
      return;
    }
    return refreshApp();
  };

  // Keep this device's push registration healthy: tokens can rotate or be
  // killed on Apple's side. Throttled inside; never prompts.
  const playerId = player?.id;
  useEffect(() => {
    if (!playerId) return;
    void refreshPushRegistration();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshPushRegistration();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [playerId]);

  const active = sectionOf(pathname);
  const hideNav = pathname.startsWith("/admin") || pathname === "/login";

  return (
    <>
      <header className="app-header">
        <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="Tweet Tweet Golf home">
          <BrandMark className="h-9 w-9 shrink-0 rounded-[10px] ring-1 ring-white/15" />
          <Wordmark className="truncate text-lg" />
        </Link>
        {!player && !loading && (
          <Link to="/login" className="inv-signin">
            <LogIn className="h-4 w-4" /> {user ? "Finish joining" : "Sign in"}
          </Link>
        )}
      </header>
      <div className="app-header-spacer" />

      <PullToRefresh onRefresh={onRefresh}>
        {!isOnline && (
          <div role="status" className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-sm font-semibold text-white">
            <WifiOff className="h-4 w-4" />
            Offline — scores save on this phone and sync when you reconnect
          </div>
        )}

        <main className={"app-container" + (hideNav ? "" : " has-bottom-nav")}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </main>
      </PullToRefresh>

      {!hideNav && (
        <nav className="bottom-nav" aria-label="Primary">
          {TABS.map(({ id, to, label, Icon }) =>
            id === "play" ? (
              <Link key={id} to={to} className="bottom-nav-play" aria-current={active === id ? "page" : undefined}>
                <span className="bottom-nav-play-btn">
                  <Icon className="h-6 w-6" strokeWidth={2.5} />
                </span>
                {label}
              </Link>
            ) : (
              <Link key={id} to={to} className="bottom-nav-item" aria-current={active === id ? "page" : undefined}>
                <Icon className="h-5 w-5" strokeWidth={active === id ? 2.5 : 2} />
                {label}
              </Link>
            ),
          )}
        </nav>
      )}
    </>
  );
}
