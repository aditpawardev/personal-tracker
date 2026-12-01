import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { BarChart3, BookOpen, Briefcase, Calculator, Code, Globe, Home, Menu as MenuIcon, Moon, Settings, Sun, X } from "lucide-react";
import { entriesEarned, pointsEarned } from "../domain/tree";
import { useStore } from "../state/store";
import { useUi } from "../state/ui";
import { Banners } from "./Banners";
import { Toaster } from "./Toaster";

const SECTION_ICONS: Record<string, typeof Home> = { aptitude: Calculator, dsa: Code, gk: Globe, "tech-interview": Briefcase };

export function Layout({ children }: { children: ReactNode }) {
  const { tree } = useStore();
  const { theme, toggleTheme } = useUi();
  const [drawer, setDrawer] = useState(false);
  const close = () => setDrawer(false);
  const o = tree.overall;
  const link = ({ isActive }: { isActive: boolean }) => (isActive ? "nav__link nav__link--active" : "nav__link");

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon-btn topbar__menu" aria-label={drawer ? "Close navigation" : "Open navigation"} aria-expanded={drawer} onClick={() => setDrawer((d) => !d)}>
          {drawer ? <X size={20} /> : <MenuIcon size={20} />}
        </button>
        <NavLink to="/" className="topbar__title">
          Placement Tracker
        </NavLink>
        <nav className="topbar__links" aria-label="Quick links">
          <NavLink to="/" end className={link}>
            Home
          </NavLink>
          <NavLink to="/analytics" className={link}>
            Progress
          </NavLink>
        </nav>
        <div className="topbar__spacer" />
        <div className="topbar__overall" title="Accumulated study points, and subtopics with at least one entry. This is activity, not a completion percentage.">
          <strong>{pointsEarned(o).toLocaleString()}</strong> pts · {o.touched}/{o.subtopicCount} touched
          <span className="sr-only"> ({entriesEarned(o)} study entries)</span>
        </div>
        <button className="icon-btn" aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} onClick={toggleTheme}>
          {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </header>

      <aside className={drawer ? "sidebar sidebar--open" : "sidebar"}>
        <nav className="nav" aria-label="Main navigation">
          <NavLink to="/" end className={link} onClick={close}>
            <Home size={18} aria-hidden />
            <span>Home</span>
          </NavLink>
          {tree.sections.map((s) => {
            const Icon = SECTION_ICONS[s.id] ?? BookOpen;
            return (
              <NavLink key={s.id} to={`/s/${s.id}`} className={link} onClick={close}>
                <Icon size={18} aria-hidden />
                <span>{s.name}</span>
              </NavLink>
            );
          })}
          <NavLink to="/analytics" className={link} onClick={close}>
            <BarChart3 size={18} aria-hidden />
            <span>Progress / Analytics</span>
          </NavLink>
          <NavLink to="/settings" className={link} onClick={close}>
            <Settings size={18} aria-hidden />
            <span>Settings</span>
          </NavLink>
        </nav>
      </aside>
      {drawer && <div className="scrim" onClick={close} aria-hidden />}

      <main className="main">
        <Banners />
        {children}
      </main>
      <Toaster />
    </div>
  );
}
