// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createBackup } from "../domain/backup";
import { syllabus } from "../domain/syllabus";
import { createEmptyUserData } from "../domain/userData";
import { KEYS, loadData } from "../storage/storage";
import { cleanup, FakeStorage, renderApp } from "../../tests/render";

afterEach(cleanup);

const saved = (s: FakeStorage) => {
  const r = loadData(s, syllabus);
  if (r.status !== "ok") throw new Error(`storage status: ${r.status}`);
  return r.data;
};
const nav = () => within(screen.getByRole("navigation", { name: "Main navigation" }));
const openAptitude = () => {
  fireEvent.click(nav().getByRole("link", { name: "Aptitude" }));
  fireEvent.click(screen.getByRole("button", { name: "Quantitative Aptitude" }));
};

describe("first run", () => {
  it("starts empty, with no fake progress", () => {
    const { storage } = renderApp();
    expect(screen.getByText(/Nothing recorded yet/)).toBeTruthy();
    expect(saved(storage).entries).toHaveLength(0);
  });
  it("has the four sections in the sidebar", () => {
    renderApp();
    for (const name of ["Aptitude", "DSA / LeetCode", "General Knowledge & Technical Knowledge", "Technical & Interview Prep", "Settings"]) {
      expect(nav().getByRole("link", { name })).toBeTruthy();
    }
  });
});

describe("topics expand and collapse", () => {
  it("opens and closes a main topic", () => {
    renderApp({ route: "/s/aptitude" });
    const toggle = screen.getByRole("button", { name: "Quantitative Aptitude" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Number System")).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.queryByText("Number System")).toBeNull();
  });
  it("expand all / collapse all", () => {
    renderApp({ route: "/s/aptitude" });
    fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(screen.getByText("Number System")).toBeTruthy();
    expect(screen.getByText("Parts of Speech")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.queryByText("Number System")).toBeNull();
  });
});

describe("tick and plus", () => {
  it("the tick button records +1, saves it, and can be undone", async () => {
    const { storage } = renderApp({ route: "/s/aptitude" });
    fireEvent.click(screen.getByRole("button", { name: "Quantitative Aptitude" }));
    const tick = screen.getByRole("button", { name: "Record a study session for Number System (+1)" });
    fireEvent.click(tick);
    fireEvent.click(tick);
    expect(saved(storage).entries.map((e) => [e.points, e.source])).toEqual([[1, "tick"], [1, "tick"]]);
    expect(screen.getAllByText(/pts · 2 entries/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(saved(storage).entries).toHaveLength(1));
  });
  it("the + dialog adds custom points with a note, and rejects invalid points", () => {
    const { storage } = renderApp({ route: "/s/aptitude" });
    fireEvent.click(screen.getByRole("button", { name: "Quantitative Aptitude" }));
    fireEvent.click(screen.getByRole("button", { name: "Add points to Percentages" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Points"), { target: { value: "0" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add points" }));
    expect(dialog.getByRole("alert").textContent).toContain("whole number");
    expect(saved(storage).entries).toHaveLength(0);
    fireEvent.change(dialog.getByLabelText("Points"), { target: { value: "5" } });
    fireEvent.change(dialog.getByLabelText("Note (optional)"), { target: { value: "did 20 questions" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add points" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const [entry] = saved(storage).entries;
    expect(entry?.points).toBe(5);
    expect(entry?.note).toBe("did 20 questions");
    expect(entry?.source).toBe("plus");
  });
  it("offers a difficulty tag for DSA only", () => {
    renderApp({ route: "/s/dsa" });
    fireEvent.click(screen.getByRole("button", { name: "Arrays" }));
    fireEvent.click(screen.getByRole("button", { name: "Add points to Two Sum" }));
    expect(screen.getByLabelText("Difficulty (optional)")).toBeTruthy();
  });
});

describe("study history", () => {
  it("edits and deletes an individual entry", async () => {
    const { storage } = renderApp({ route: "/s/aptitude" });
    openAptitude();
    fireEvent.click(screen.getByRole("button", { name: "Record a study session for Number System (+1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Study history of Number System" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit entry of 1 points" }));
    fireEvent.change(screen.getByLabelText("Points"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(saved(storage).entries[0]?.points).toBe(4);
    fireEvent.click(screen.getByRole("button", { name: "Delete entry of 4 points" }));
    expect(saved(storage).entries).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(saved(storage).entries).toHaveLength(1));
  });
});

describe("persistence", () => {
  it("progress survives a reload (a fresh mount over the same storage)", () => {
    const first = renderApp({ route: "/s/aptitude" });
    openAptitude();
    fireEvent.click(screen.getByRole("button", { name: "Record a study session for Number System (+1)" }));
    first.unmount();
    renderApp({ storage: first.storage, route: "/" });
    expect(screen.getAllByText("Number System").length).toBeGreaterThan(0); // listed under "Recently studied"
    expect(screen.queryByText(/Nothing recorded yet/)).toBeNull();
  });
});

describe("storage failures are visible", () => {
  it("shows an alert and keeps the change on screen when saving fails", () => {
    const storage = new FakeStorage();
    renderApp({ storage, route: "/s/aptitude" });
    openAptitude();
    storage.failWrites = "QuotaExceededError";
    fireEvent.click(screen.getByRole("button", { name: "Record a study session for Number System (+1)" }));
    const alerts = screen.getAllByRole("alert").map((a: HTMLElement) => a.textContent ?? "");
    expect(alerts.some((t: string) => t.includes("could NOT be saved"))).toBe(true);
    expect(screen.getAllByText(/pts · 1 entry/).length).toBeGreaterThan(0);
  });
});

describe("search and filters", () => {
  it("search narrows to matching subtopics and ignores case", () => {
    renderApp({ route: "/s/aptitude" });
    fireEvent.change(screen.getByLabelText("Search Aptitude"), { target: { value: "LOGARITHMS" } });
    expect(screen.getByText("Logarithms")).toBeTruthy();
    expect(screen.queryByText("Number System")).toBeNull();
  });
});

describe("custom topics and archive", () => {
  it("adds a custom topic, archives it, and restores it from Settings", () => {
    renderApp({ route: "/s/gk" });
    fireEvent.click(screen.getByRole("button", { name: "Add topic" }));
    fireEvent.change(screen.getByLabelText("Topic name"), { target: { value: "Interview stories" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add topic" }));
    expect(screen.getByText("Interview stories")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More actions for Interview stories" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Archive topic/ }));
    expect(screen.queryByText("Interview stories")).toBeNull();
    fireEvent.click(nav().getByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    fireEvent.click(nav().getByRole("link", { name: "General Knowledge & Technical Knowledge" }));
    expect(screen.getByText("Interview stories")).toBeTruthy();
  });
});

describe("backup, import and reset", () => {
  it("reset asks to export first and needs the word RESET", () => {
    const { storage } = renderApp({ route: "/settings" });
    fireEvent.click(screen.getByRole("button", { name: "Reset all data…" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Export backup first" })).toBeTruthy();
    const confirm = dialog.getByRole("button", { name: "Erase everything" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText(/Type/), { target: { value: "RESET" } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    expect(saved(storage).entries).toHaveLength(0);
  });
  it("imports a valid backup after showing a preview", async () => {
    const { storage } = renderApp({ route: "/settings" });
    const data = createEmptyUserData("2026-11-01T10:00:00.000Z");
    data.entries.push({ id: "x1", nodeId: "aptitude/quantitative-aptitude/logarithms", points: 6, source: "plus", studiedAt: "2026-11-02T10:00:00.000Z", createdAt: "2026-11-02T10:00:00.000Z", updatedAt: "2026-11-02T10:00:00.000Z" });
    const file = new File([JSON.stringify(createBackup(syllabus, data, "2026-11-03T10:00:00.000Z"))], "backup.json", { type: "application/json" });
    await act(async () => {
      fireEvent.change(document.getElementById("import-file")!, { target: { files: [file] } });
    });
    await waitFor(() => expect(screen.getByText(/contains 1 entry/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Replace my data" }));
    expect(saved(storage).entries.map((e) => e.points)).toEqual([6]);
  });
  it("rejects a file that is not a backup, and changes nothing", async () => {
    const { storage } = renderApp({ route: "/settings" });
    const before = storage.map.get(KEYS.data);
    const file = new File(["{\"hello\":1}"], "nope.json", { type: "application/json" });
    await act(async () => {
      fireEvent.change(document.getElementById("import-file")!, { target: { files: [file] } });
    });
    await waitFor(() => expect(screen.getByText(/cannot be imported/)).toBeTruthy());
    expect(storage.map.get(KEYS.data)).toBe(before);
  });
});

describe("theme", () => {
  it("toggles between light and dark and remembers the choice", () => {
    const { storage } = renderApp();
    fireEvent.click(screen.getByRole("button", { name: /Switch to (dark|light) theme/ }));
    const theme = document.documentElement.dataset.theme;
    expect(["light", "dark"]).toContain(theme);
    expect(JSON.parse(storage.map.get(KEYS.ui) ?? "{}").theme).toBe(theme);
  });
});
