import { Link, Outlet } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useInstallPrompt } from "../hooks/useInstallPrompt";
import { InstallGuideModal } from "../components/InstallGuideModal";
import { useOnlineStatusWithHistory } from "../hooks/useOnlineStatus";
import "./style.css";

export default function Shell() {
  const { player, user, logout } = useAuth();
  const { guideOpen, openGuide, closeGuide } = useInstallPrompt();
  const { isOnline } = useOnlineStatusWithHistory();
  return (
    <>
      <header className="inv-header">
        <div>
          <Link to="/">
            <img src="/images/pigandpin-logo.svg" alt="" />
            Pig &amp; Pin
          </Link>
          <nav>
            {player?.isAdmin && <Link to="/admin">Admin</Link>}
            {user ? (
              <button onClick={() => void logout()}>Sign out</button>
            ) : (
              <Link to="/login">Sign in</Link>
            )}
          </nav>
        </div>
      </header>
      <main className="inv-main">
        {!isOnline && (
          <p role="status">Offline · Score edits will sync on reconnect.</p>
        )}
        <Outlet />
      </main>
      <footer className="inv-footer">
        <Link to="/">Invitational home</Link>
        <button onClick={openGuide}>Install app</button>
      </footer>
      <InstallGuideModal isOpen={guideOpen} onClose={closeGuide} />
    </>
  );
}
