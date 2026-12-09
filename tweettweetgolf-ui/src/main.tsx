import React from "react";
import { markAppUpdateAvailable } from "./hooks/useAppUpdate";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import "@fontsource-variable/archivo/wdth.css";
import "./index.css";
import "./firebase";
import { isNativeApp } from "./native";
import { listenForNativeNotificationTaps } from "./messaging";
import { listenForAppLinks } from "./deepLinks";
import { StatusBar, Style } from "@capacitor/status-bar";
import { recoverFromStaleChunk } from "./utils/swRecovery";
import { lazyWithRecovery } from "./utils/lazyWithRecovery";
import { AuthProvider } from "./contexts/AuthContext";
import { LayoutProvider } from "./contexts/LayoutContext";
import { ToastProvider } from "./contexts/ToastContext";
import Shell from "./invitational/Shell";
import ErrorBoundary from "./components/ErrorBoundary";
import RequireAdmin from "./components/RequireAdmin";
import { Link, Navigate, Outlet } from "react-router-dom";

const AdminHome = lazyWithRecovery(() => import("./routes/admin/AdminHome"));
const Login = lazyWithRecovery(() => import("./routes/Login"));
const Profile = lazyWithRecovery(() => import("./routes/Profile"));
const RoundsHome = lazyWithRecovery(() => import("./rounds/RoundsHome"));
const MyRound = lazyWithRecovery(() => import("./rounds/MyRound"));
const MyRounds = lazyWithRecovery(() => import("./rounds/MyRounds"));
const FriendsPage = lazyWithRecovery(() => import("./rounds/FriendsPage"));
const FriendProfilePage = lazyWithRecovery(() => import("./rounds/PlayerProfile"));
const MePage = lazyWithRecovery(() => import("./rounds/MePage"));
const NotificationsPage = lazyWithRecovery(() => import("./rounds/NotificationsPage"));
const OutingPage = lazyWithRecovery(() => import("./rounds/OutingPage"));
const OutingEdit = lazyWithRecovery(() => import("./rounds/OutingEdit"));
const GroupCard = lazyWithRecovery(() => import("./rounds/GroupCard"));
const Players = lazyWithRecovery(() => import("./routes/admin/PlayersAdmin"));
const Courses = lazyWithRecovery(() => import("./routes/admin/CoursesAdmin"));
const CourseEdit = lazyWithRecovery(() => import("./routes/admin/CourseEdit"));

const router = createBrowserRouter([
  {
    path: "/",
    element: <Shell />,
    errorElement: <ErrorBoundary />,
    children: [
      // Tabs: Home, Rounds, Play, Friends, Me
      { index: true, element: <RoundsHome /> },
      { path: "rounds", element: <MyRounds /> },
      { path: "play", element: <MyRound /> },
      { path: "friends", element: <FriendsPage /> },
      { path: "friends/:playerId", element: <FriendProfilePage /> },
      { path: "me", element: <MePage /> },
      { path: "me/edit", element: <Profile /> },
      { path: "me/notifications", element: <NotificationsPage /> },
      { path: "settings/notifications", element: <Navigate to="/me/notifications" replace /> },
      { path: "rounds/new", element: <OutingEdit /> },
      { path: "rounds/:outingId", element: <OutingPage /> },
      { path: "rounds/:outingId/edit", element: <OutingEdit /> },
      { path: "rounds/:outingId/card/:groupId", element: <GroupCard /> },
      { path: "login", element: <Login /> },
      { path: "profile", element: <Navigate to="/me/edit" replace /> },
      {
        path: "admin",
        element: (
          <RequireAdmin>
            <Outlet />
          </RequireAdmin>
        ),
        children: [
          { index: true, element: <AdminHome /> },
          { path: "players", element: <Players /> },
          { path: "courses", element: <Courses /> },
          { path: "courses/:courseId", element: <CourseEdit /> },
        ],
      },
      {
        path: "*",
        element: (
          <p>
            Page unavailable. <Link to="/">Back home</Link>
          </p>
        ),
      },
    ],
  },
]);

// Updates activate automatically, but never force-refresh the user's page.
// Workbox can report external activations too; these must not cause reload loops.
// The native app ships its files inside the app, so it has no service worker:
// it updates when a new build is installed.
if (!isNativeApp()) registerSW({
  immediate: true,
  onNeedReload: markAppUpdateAvailable,
  onRegisteredSW(_swUrl, registration) {
    if (registration) {
      // Defer explicit update checks while a scorecard is open.
      const onScorecard = () => location.pathname.includes("/card/");
      const maybeUpdate = () => {
        if (onScorecard()) return;
        registration.update().catch(() => {});
      };
      setInterval(maybeUpdate, 60_000);
      // iOS home-screen PWAs spend most of their life backgrounded; check for a
      // new version the moment the app is brought back to the foreground, so a
      // deploy is picked up on resume instead of waiting out the 60s poll (which
      // shrinks the window where a navigation can hit a now-stale chunk).
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          maybeUpdate();
        }
      });
    }
  },
});

// Native app: tapping a push notification opens its deep link.
listenForNativeNotificationTaps((path) => void router.navigate(path));
// Native app: tweettweetgolfapp.web.app links tapped elsewhere open their page.
listenForAppLinks((path) => void router.navigate(path));

// Light status-bar text over the navy header in the native app.
if (isNativeApp()) void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});

// Share the route recovery guard so concurrent chunk failures cannot reload
// indefinitely. Let the failed import reach the error boundary after the retry.
window.addEventListener("vite:preloadError", () => {
  recoverFromStaleChunk();
});

// Ask the browser to exempt this origin's storage from eviction under storage
// pressure. Everything offline scoring depends on lives in IndexedDB —
// Firestore's cache AND its queue of unsent score writes, plus the auth
// session — and iOS can silently evict all of it from an idle app, losing
// queued scores. Best-effort: browsers may decline (the pre-round readiness
// check re-requests from a user gesture, which improves grant odds).
if (typeof navigator !== "undefined" && navigator.storage?.persist) {
  void navigator.storage.persist().catch(() => {});
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AuthProvider>
      <LayoutProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </LayoutProvider>
    </AuthProvider>
  </React.StrictMode>,
);
