import React from "react";
import { markAppUpdateAvailable } from "./hooks/useAppUpdate";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/cinzel/latin-700.css";
import "./index.css";
import "./firebase";
import { recoverFromStaleChunk } from "./utils/swRecovery";
import { lazyWithRecovery } from "./utils/lazyWithRecovery";
import { AuthProvider } from "./contexts/AuthContext";
import { LayoutProvider } from "./contexts/LayoutContext";
import { ToastProvider } from "./contexts/ToastContext";
import Shell from "./invitational/Shell";
import Leaderboard from "./invitational/Leaderboard";
import ErrorBoundary from "./components/ErrorBoundary";
import RequireAdmin from "./components/RequireAdmin";
import { Link, Outlet } from "react-router-dom";

const Admin = lazyWithRecovery(() => import("./invitational/Admin"));
const Field = lazyWithRecovery(() => import("./invitational/Field"));
const Groups = lazyWithRecovery(() => import("./invitational/Groups"));
const MyCard = lazyWithRecovery(() => import("./invitational/MyCard"));
const Card = lazyWithRecovery(() => import("./invitational/Card"));
const Login = lazyWithRecovery(() => import("./routes/Login"));
const Profile = lazyWithRecovery(() => import("./routes/Profile"));
const RoundsHome = lazyWithRecovery(() => import("./rounds/RoundsHome"));
const MyRound = lazyWithRecovery(() => import("./rounds/MyRound"));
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
      // Friends-app rounds
      { index: true, element: <RoundsHome /> },
      { path: "play", element: <MyRound /> },
      { path: "rounds/new", element: <OutingEdit /> },
      { path: "rounds/:outingId", element: <OutingPage /> },
      { path: "rounds/:outingId/edit", element: <OutingEdit /> },
      { path: "rounds/:outingId/card/:groupId", element: <GroupCard /> },
      // The Invitational (newest event by default, or a specific /event/:id)
      { path: "invitational", element: <Leaderboard /> },
      { path: "invitational/groups", element: <Groups /> },
      { path: "invitational/field", element: <Field /> },
      { path: "invitational/my-card", element: <MyCard /> },
      { path: "event/:eventId", element: <Leaderboard /> },
      { path: "event/:eventId/groups", element: <Groups /> },
      { path: "event/:eventId/field", element: <Field /> },
      { path: "event/:eventId/my-card", element: <MyCard /> },
      { path: "event/:eventId/player/:playerId", element: <Field /> },
      { path: "event/:eventId/card/:day/:group", element: <Card /> },
      { path: "login", element: <Login /> },
      { path: "profile", element: <Profile /> },
      {
        path: "admin",
        element: (
          <RequireAdmin>
            <Outlet />
          </RequireAdmin>
        ),
        children: [
          { index: true, element: <Admin /> },
          { path: "event/:eventId", element: <Admin /> },
          { path: "players", element: <Players /> },
          { path: "courses", element: <Courses /> },
          { path: "courses/:courseId", element: <CourseEdit /> },
        ],
      },
      {
        path: "*",
        element: (
          <p>
            Page unavailable. <Link to="/">Back to rounds</Link>
          </p>
        ),
      },
    ],
  },
]);

// Updates activate automatically, but never force-refresh the user's page.
// Workbox can report external activations too; these must not cause reload loops.
registerSW({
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
