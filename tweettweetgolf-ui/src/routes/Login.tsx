import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ScanFace } from "lucide-react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { Button } from "../components/ui/button";
import { inputClass } from "../components/admin/inputStyles";
import { Panel, PageLoading } from "../invitational/ui";
import { membersApi, parseIndexInput } from "../api/members";
import { getErrorMessage } from "../api/errors";
import {
  biometryLabel,
  hasSavedLogin,
  offerDeclined,
  saveLogin,
  forgetLogin,
  setOfferDeclined,
  unlockSavedLogin,
  type BiometryLabel,
} from "../biometrics";

type Mode = "login" | "signup" | "forgot";

function LabeledInput({ id, label, hint, ...props }: { id: string; label: string; hint?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input id={id} className={inputClass} {...props} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Message({ kind, children }: { kind: "error" | "success"; children: ReactNode }) {
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={
        "rounded-lg px-3 py-2 text-center text-sm " +
        (kind === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")
      }
    >
      {children}
    </div>
  );
}

/**
 * Signed in but not yet a member: add your name (and index) to get a player.
 * Shown after "Create account", and to any account that isn't linked yet.
 */
function JoinClub() {
  const { user, refreshPlayer, logout } = useAuth();
  const [name, setName] = useState(user?.displayName ?? "");
  const [index, setIndex] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const handicapIndex = parseIndexInput(index);
    if (handicapIndex === undefined) {
      setError("Handicap index should look like 12.4 (or +1.2 for a plus handicap).");
      return;
    }
    setBusy(true);
    try {
      await membersApi.joinClub({ displayName: name, handicapIndex });
      await refreshPlayer();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't finish setting up. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-center text-sm text-muted-foreground">
        Signed in as <strong>{user?.email}</strong>. Add your name to finish setting up.
      </p>
      <LabeledInput id="name" label="Your name" value={name} onChange={(e) => setName(e.target.value)} placeholder="First Last" autoComplete="name" required />
      <LabeledInput
        id="index"
        label="Handicap index (optional)"
        value={index}
        onChange={(e) => setIndex(e.target.value)}
        inputMode="decimal"
        placeholder="e.g. 12.4"
        hint="Use +1.2 for a plus handicap. You can change it any time from your profile."
      />
      {error && <Message kind="error">{error}</Message>}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Saving…" : "Finish"}
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={() => void logout()}>
        Use a different account
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Already played with the group under another login? Ask an admin to link this email to your player instead.
      </p>
    </form>
  );
}

export default function Login() {
  const { login, signup, resetPassword, player, user, loading: authLoading } = useAuth();
  const location = useLocation();

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  // Native app: "Face ID" / "Touch ID" when available, and whether a login is saved for it.
  const [bioLabel, setBioLabel] = useState<BiometryLabel | null>(null);
  const [bioSaved, setBioSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const label = await biometryLabel();
      const saved = label ? await hasSavedLogin() : false;
      if (!cancelled) {
        setBioLabel(label);
        setBioSaved(saved);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (player) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from || "/"} replace />;
  }
  if (authLoading) return <PageLoading />;

  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    setSuccess("");
  };

  /** After a password sign-in: keep a saved login current, or offer to save one. */
  async function afterPasswordSignIn(signedInEmail: string, signedInPassword: string) {
    if (!bioLabel) return;
    if (bioSaved) {
      // They may have changed their password; keep the saved copy working.
      await saveLogin(signedInEmail, signedInPassword).catch(() => {});
      return;
    }
    if (offerDeclined()) return;
    if (confirm(`Use ${bioLabel} to sign in next time?`)) {
      await saveLogin(signedInEmail, signedInPassword).catch(() => {});
    } else {
      setOfferDeclined();
    }
  }

  async function signInWithBiometrics() {
    if (!bioLabel) return;
    setError("");
    setSuccess("");
    const saved = await unlockSavedLogin(bioLabel);
    if (!saved) return; // cancelled or not recognised: the form is still there
    setBusy(true);
    try {
      const r = await login(saved.email, saved.password);
      if (!r.success) {
        if (r.error === "Invalid email or password") {
          // Password changed elsewhere: drop the stale copy.
          await forgetLogin();
          setBioSaved(false);
          setEmail(saved.email);
          setError(`Your saved ${bioLabel} login no longer works. Sign in with your password to set it up again.`);
        } else {
          setError(r.error || "Something went wrong");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!email.trim()) return setError("Please enter your email");
    if (mode !== "forgot" && !password) return setError("Please enter a password");
    setBusy(true);
    try {
      if (mode === "forgot") {
        const r = await resetPassword(email.trim());
        if (r.success) {
          setSuccess("Password reset email sent. Check your inbox.");
          setMode("login");
        } else setError(r.error || "Failed to send reset email");
      } else {
        const r = mode === "signup" ? await signup(email.trim(), password) : await login(email.trim(), password);
        // On success onAuthStateChanged sets user/player; this page then shows
        // the join step (no player yet) or redirects (member).
        if (!r.success) setError(r.error || "Something went wrong");
        else await afterPasswordSignIn(email.trim(), password);
      }
    } finally {
      setBusy(false);
    }
  }

  const title = user ? "Almost done" : mode === "signup" ? "Create account" : mode === "forgot" ? "Reset password" : "Sign in";

  return (
    <div className="mx-auto max-w-sm px-4 py-8">
      <h1 className="mb-4 text-center font-display text-xl font-bold tracking-wide">{title}</h1>
      <Panel className="p-5">
        {user ? (
          <JoinClub />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {mode === "login" && bioLabel && bioSaved && (
              <>
                <Button type="button" className="w-full" disabled={busy} onClick={() => void signInWithBiometrics()}>
                  <ScanFace className="mr-2 h-4 w-4" /> Sign in with {bioLabel}
                </Button>
                <p className="text-center text-xs text-muted-foreground">or use your password</p>
              </>
            )}
            <LabeledInput
              id="email"
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              autoCapitalize="none"
            />
            {mode !== "forgot" && (
              <LabeledInput
                id="password"
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                hint={mode === "signup" ? "At least 6 characters." : undefined}
              />
            )}
            {error && <Message kind="error">{error}</Message>}
            {success && <Message kind="success">{success}</Message>}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy
                ? "Working…"
                : mode === "signup"
                  ? "Create account"
                  : mode === "forgot"
                    ? "Send reset email"
                    : "Sign in"}
            </Button>
            <div className="flex justify-between text-sm">
              {mode === "login" ? (
                <>
                  <button type="button" className="text-primary underline" onClick={() => switchMode("signup")}>
                    New here? Create account
                  </button>
                  <button type="button" className="text-muted-foreground underline" onClick={() => switchMode("forgot")}>
                    Forgot password?
                  </button>
                </>
              ) : (
                <button type="button" className="text-primary underline" onClick={() => switchMode("login")}>
                  Back to sign in
                </button>
              )}
            </div>
          </form>
        )}
      </Panel>
    </div>
  );
}
