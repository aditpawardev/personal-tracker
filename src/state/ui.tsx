import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DEFAULT_VIEW, type ViewOptions } from "../domain/selectors";
import { KEYS, type StorageLike } from "../storage/storage";

/** Interface state only (theme, open topics, filters). Never contains study data and is not exported. */
export interface UiState {
  theme: "light" | "dark" | null; // null = follow the system
  expanded: Record<string, boolean>;
  views: Record<string, ViewOptions>;
}
const EMPTY: UiState = { theme: null, expanded: {}, views: {} };

export function loadUiState(store: StorageLike): UiState {
  try {
    const raw = store.getItem(KEYS.ui);
    if (!raw) return EMPTY;
    const p = JSON.parse(raw) as Partial<UiState>;
    return {
      theme: p.theme === "light" || p.theme === "dark" ? p.theme : null,
      expanded: p.expanded && typeof p.expanded === "object" ? p.expanded : {},
      views: p.views && typeof p.views === "object" ? p.views : {},
    };
  } catch {
    return EMPTY;
  }
}

export function effectiveTheme(theme: UiState["theme"]): "light" | "dark" {
  if (theme) return theme;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

interface UiApi {
  ui: UiState;
  theme: "light" | "dark";
  setTheme(t: UiState["theme"]): void;
  toggleTheme(): void;
  isExpanded(id: string): boolean;
  setExpanded(ids: string[], open: boolean): void;
  toggleExpanded(id: string): void;
  viewFor(sectionId: string): ViewOptions;
  setView(sectionId: string, patch: Partial<ViewOptions>): void;
  reset(): void;
}

const Ctx = createContext<UiApi | null>(null);

export function UiProvider({ storage, children }: { storage: StorageLike; children: ReactNode }) {
  const [ui, setUi] = useState<UiState>(() => loadUiState(storage));

  useEffect(() => {
    try {
      storage.setItem(KEYS.ui, JSON.stringify(ui));
    } catch {
      /* interface preferences are not worth an error banner */
    }
    document.documentElement.dataset.theme = effectiveTheme(ui.theme);
  }, [ui, storage]);

  const setTheme = useCallback((theme: UiState["theme"]) => setUi((u) => ({ ...u, theme })), []);
  const api = useMemo<UiApi>(() => {
    const theme = effectiveTheme(ui.theme);
    return {
      ui,
      theme,
      setTheme,
      toggleTheme: () => setTheme(theme === "dark" ? "light" : "dark"),
      isExpanded: (id) => ui.expanded[id] === true,
      setExpanded: (ids, open) =>
        setUi((u) => {
          const expanded = { ...u.expanded };
          for (const id of ids) expanded[id] = open;
          return { ...u, expanded };
        }),
      toggleExpanded: (id) => setUi((u) => ({ ...u, expanded: { ...u.expanded, [id]: !u.expanded[id] } })),
      viewFor: (sectionId) => ui.views[sectionId] ?? DEFAULT_VIEW,
      setView: (sectionId, patch) =>
        setUi((u) => ({ ...u, views: { ...u.views, [sectionId]: { ...(u.views[sectionId] ?? DEFAULT_VIEW), ...patch } } })),
      reset: () => setUi(EMPTY),
    };
  }, [ui, setTheme]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useUi(): UiApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useUi must be used inside <UiProvider>");
  return v;
}
