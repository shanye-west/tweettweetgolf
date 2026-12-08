import type { ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { ChevronRight, Download, LogOut, Pencil, Shield } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useInstallPrompt } from "../hooks/useInstallPrompt";
import { InstallGuideModal } from "../components/InstallGuideModal";
import { isStandalone } from "../messaging";
import { PageLoading, Panel, SectionTitle } from "../invitational/ui";
import { PlayerProfileView } from "./PlayerProfile";

function SettingRow({ icon, children, to, onClick }: { icon: ReactNode; children: ReactNode; to?: string; onClick?: () => void }) {
  const cls = "flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium";
  const body = (
    <>
      <span className="text-muted-foreground">{icon}</span>
      <span className="flex-1">{children}</span>
      <ChevronRight className="h-4 w-4 text-muted-foreground" />
    </>
  );
  return to ? (
    <Link to={to} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

/** /me — your profile, plus settings and account actions. */
export default function MePage() {
  const { user, player, loading, logout } = useAuth();
  const { guideOpen, openGuide, closeGuide } = useInstallPrompt();
  if (loading) return <PageLoading />;
  if (!user || !player) return <Navigate to="/login" state={{ from: "/me" }} replace />;

  return (
    <>
      <PlayerProfileView
        player={player}
        actions={
          <Link
            to="/me/edit"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/30 px-3.5 py-1.5 text-sm font-semibold"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit profile
          </Link>
        }
      />
      <div className="px-4 pb-4">
        <SectionTitle>Settings</SectionTitle>
        <Panel>
          <div className="divide-y divide-border/60">
            <SettingRow icon={<Pencil className="h-4 w-4" />} to="/me/edit">
              Name, handicap index and GHIN
            </SettingRow>
            {!isStandalone() && (
              <SettingRow icon={<Download className="h-4 w-4" />} onClick={openGuide}>
                Add the app to your home screen
              </SettingRow>
            )}
            {player.isAdmin && (
              <SettingRow icon={<Shield className="h-4 w-4" />} to="/admin">
                Admin: players and courses
              </SettingRow>
            )}
            <SettingRow
              icon={<LogOut className="h-4 w-4" />}
              onClick={() => {
                if (confirm("Sign out? You'll need to sign back in to enter scores.")) void logout();
              }}
            >
              Sign out
            </SettingRow>
          </div>
        </Panel>
        <p className="mt-3 text-center text-xs text-muted-foreground">Signed in as {user.email}</p>
      </div>
      <InstallGuideModal isOpen={guideOpen} onClose={closeGuide} />
    </>
  );
}
