import { Suspense } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { ClipboardPen, Download, Flag, LogIn, Medal, Shield, Trophy, UserRound, Users, UsersRound, WifiOff } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useInstallPrompt } from "../hooks/useInstallPrompt";
import { InstallGuideModal } from "../components/InstallGuideModal";
import { useOnlineStatusWithHistory } from "../hooks/useOnlineStatus";
import { isStandalone } from "../messaging";
import PullToRefresh from "../components/PullToRefresh";
import { useToast } from "../contexts/ToastContext";
import { FLUSH_SAVES_EVENT } from "../hooks/useVisibilityFlush";
import { waitForPendingWrites } from "firebase/firestore";
import { db } from "../firebase";
import { PageLoading } from "./ui";
import "./style.css";

type Section = "board" | "card" | "groups" | "field" | "rounds" | "play" | "events";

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

function sectionOf(rest: string): Section {
  if (rest.startsWith("/my-card") || rest.startsWith("/card/")) return "card";
  if (rest.startsWith("/groups")) return "groups";
  if (rest.startsWith("/field") || rest.startsWith("/player/")) return "field";
  return "board";
}

type Tab = { id: Section; to: string; label: string; Icon: typeof Trophy };

/** The everyday app: rounds, my card, and the Invitational as an event. */
const APP_TABS: Tab[] = [
  { id: "rounds", to: "/", label: "Rounds", Icon: Flag },
  { id: "play", to: "/play", label: "My Card", Icon: ClipboardPen },
  { id: "events", to: "/invitational", label: "Events", Icon: Medal },
];

function appSectionOf(pathname: string): Section {
  if (pathname === "/play" || /^\/rounds\/[^/]+\/card\//.test(pathname)) return "play";
  return "rounds";
}

/** Inside the Invitational (relative to its base path). */
const TABS: Tab[] = [
  { id: "board", to: "", label: "Leaders", Icon: Trophy },
  { id: "card", to: "/my-card", label: "My Card", Icon: ClipboardPen },
  { id: "groups", to: "/groups", label: "Groups", Icon: UsersRound },
  { id: "field", to: "/field", label: "Field", Icon: Users },
];

export default function Shell() {
  const { player, user, loading } = useAuth();
  const { guideOpen, openGuide, closeGuide } = useInstallPrompt();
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

  // Inside the Invitational the tabs stay in the event being viewed
  // (/event/:id/...) or the newest one (/invitational/...); elsewhere the
  // everyday app tabs show.
  const match = pathname.match(/^\/event\/([^/]+)(.*)$/) ?? pathname.match(/^(\/invitational)(.*)$/);
  const inEvent = !!match;
  const base = match ? (match[1] === "/invitational" ? "/invitational" : "/event/" + match[1]) : "";
  const tabs = inEvent ? TABS : APP_TABS;
  const active = inEvent ? sectionOf(match[2]) : appSectionOf(pathname);
  const hideNav = pathname.startsWith("/admin") || pathname === "/login";

  return (
    <>
      <header className="app-header">
        <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="Tweet Tweet Golf home">
          <img
            src="/images/tweettweetgolf-mark.png"
            alt=""
            className="h-10 w-10 shrink-0 rounded-lg ring-2 ring-[var(--brand-gold)]"
          />
          <span className="min-w-0 leading-none">
            <span className="block truncate font-display text-lg font-bold tracking-wide">Tweet Tweet Golf</span>
          </span>
        </Link>
        <div className="flex items-center gap-1">
          {!isStandalone() && (
            <button onClick={openGuide} className="inv-icon-btn" aria-label="Install app">
              <Download className="h-5 w-5" />
            </button>
          )}
          {player?.isAdmin && (
            <Link to="/admin" className="inv-icon-btn" aria-label="Admin">
              <Shield className="h-5 w-5" />
            </Link>
          )}
          {player ? (
            <Link to="/profile" className="inv-icon-btn" aria-label="My profile">
              <UserRound className="h-5 w-5" />
            </Link>
          ) : user && !loading ? (
            <Link to="/login" className="inv-signin">
              <LogIn className="h-4 w-4" /> Finish joining
            </Link>
          ) : (
            <Link to="/login" className="inv-signin">
              <LogIn className="h-4 w-4" /> Sign in
            </Link>
          )}
        </div>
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
          {tabs.map(({ id, to, label, Icon }) => (
            <Link
              key={id}
              to={inEvent ? base + to : to}
              className="bottom-nav-item"
              aria-current={active === id ? "page" : undefined}
            >
              <Icon className="h-5 w-5" strokeWidth={active === id ? 2.5 : 2} />
              {label}
            </Link>
          ))}
        </nav>
      )}
      <InstallGuideModal isOpen={guideOpen} onClose={closeGuide} />
    </>
  );
}
