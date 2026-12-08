import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, MapPin, Users } from "lucide-react";
import { Panel } from "../../invitational/ui";

const ITEMS = [
  { to: "/admin/players", Icon: Users, title: "Players", text: "Handicap indexes, logins and admin access" },
  { to: "/admin/courses", Icon: MapPin, title: "Courses", text: "Tees, ratings, slopes and hole handicaps" },
];

/** /admin — the admin tools that apply to the whole group. */
export default function AdminHome() {
  return (
    <div className="px-4 py-4">
      <Link to="/me" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground">
        <ChevronLeft className="h-4 w-4" /> Me
      </Link>
      <h1 className="mt-1 font-display text-2xl font-extrabold text-[var(--brand-primary)]">Admin</h1>
      <Panel className="mt-4">
        <ul className="divide-y divide-border/60">
          {ITEMS.map(({ to, Icon, title, text }) => (
            <li key={to}>
              <Link to={to} className="flex items-center gap-3 px-4 py-3">
                <Icon className="h-5 w-5 shrink-0 text-[var(--brand-secondary)]" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{title}</div>
                  <div className="truncate text-xs text-muted-foreground">{text}</div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
