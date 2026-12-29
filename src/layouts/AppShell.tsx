import { ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useActiveSession } from "@/contexts/ActiveSessionContext";
import { Icon, type IconName } from "@/components/Icon";

interface AppShellProps {
  children: ReactNode;
}

interface AppShellHeaderProps {
  hasActiveSession: boolean;
}

export function AppShellHeader({ hasActiveSession }: AppShellHeaderProps) {
  const navigate = useNavigate();
  return (
    <header className="app-shell-header">
      <div className="app-shell-header-left">
        <button
          type="button"
          className="app-shell-wordmark"
          onClick={() => navigate("/diary/new")}
          aria-label="Go to session"
        >
          it's catching.
        </button>
        {hasActiveSession && (
          <span className="app-shell-session-badge" aria-label="Session active">
            <span className="session-live-dot" aria-hidden="true" />
            <span className="app-shell-session-label">SESSION</span>
          </span>
        )}
      </div>
    </header>
  );
}

type TabDef = {
  key: string;
  label: string;
  icon: IconName;
  to: string;
  isActive: (pathname: string) => boolean;
};

const TABS: TabDef[] = [
  {
    key: "diary",
    label: "Diary",
    icon: "clock",
    to: "/diary",
    isActive: (p) => p === "/diary" || p === "/diary/new" || /^\/diary(\/|$)/.test(p),
  },
  {
    key: "map",
    label: "Map",
    icon: "venue",
    to: "/map",
    isActive: (p) => p === "/map" || p.startsWith("/venue/"),
  },
  {
    key: "queries",
    label: "Advice", // 312: /queries is the advice screen
    icon: "insight",
    to: "/queries",
    isActive: (p) => p === "/queries" || p.startsWith("/queries/"),
  },
  {
    key: "more",
    label: "More",
    icon: "fly",
    to: "/more",
    isActive: (p) => p === "/more" || p === "/settings" || p.startsWith("/settings/"),
  },
];

// Routes (or route patterns) where the persistent tab bar should be hidden.
// Active-session detail pages (/diary/:id, but not /diary/new) get the EndPill
// instead — tab-hopping mid-session is intentionally suppressed.
function shouldHideTabBar(pathname: string): boolean {
  return /^\/diary\/(?!new$|settings(\/|$))[^/]+$/.test(pathname);
}

export function AppShellTabBar() {
  const { pathname } = useLocation();
  if (shouldHideTabBar(pathname)) return null;
  return (
    <nav className="app-shell-tabbar" aria-label="Primary">
      {TABS.map((tab) => {
        const active = tab.isActive(pathname);
        return (
          <NavLink
            key={tab.key}
            to={tab.to}
            className={`app-shell-tab${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <Icon
              name={tab.icon}
              size={26}
              srcSize={tab.icon === "insight" ? 64 : 128}
              className="app-shell-tab-icon"
            />
            <span className="app-shell-tab-label">{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

export default function AppShell({ children }: AppShellProps) {
  const { active } = useActiveSession();

  return (
    <div className="app-shell">
      <AppShellHeader
        hasActiveSession={active}
      />
      <main className="app-shell-main">{children}</main>
      <AppShellTabBar />
    </div>
  );
}
