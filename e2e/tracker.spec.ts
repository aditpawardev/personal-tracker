import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const open = async (page: Page, hash = "/") => {
  await page.goto(`./#${hash}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
};
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1200) < 720;
const goTo = async (page: Page, linkName: string) => {
  if (isMobile(page)) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: linkName }).click();
};

test("starts empty, and every section and topic is reachable", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Nothing recorded yet")).toBeVisible();
  for (const section of ["Aptitude", "DSA / LeetCode", "General Knowledge & Technical Knowledge", "Technical & Interview Prep"]) {
    await goTo(page, section);
    await expect(page.getByRole("heading", { level: 1, name: section })).toBeVisible();
  }
});

test("record progress with tick and +, reload, and it is still there", async ({ page }) => {
  await open(page, "/s/aptitude");
  await page.getByRole("button", { name: "Quantitative Aptitude", exact: true }).click();
  await page.getByRole("button", { name: "Record a study session for Number System (+1)" }).click();
  await page.getByRole("button", { name: "Add points to Number System" }).click();
  await page.locator("#add-points").fill("4");
  await page.getByLabel("Note (optional)").fill("worked through 15 problems");
  await page.getByRole("button", { name: "Add points", exact: true }).click();
  await expect(page.getByText(/5\s*pts · 2 entries/).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText(/5\s*pts · 2 entries/).first()).toBeVisible();
  await expect(page.locator(".topbar__overall")).toContainText("5");
});

test("history: edit and delete an entry, with undo", async ({ page }) => {
  await open(page, "/s/aptitude");
  await page.getByRole("button", { name: "Quantitative Aptitude", exact: true }).click();
  await page.getByRole("button", { name: "Record a study session for Percentages (+1)" }).click();
  await page.getByRole("button", { name: "Study history of Percentages" }).click();
  await page.getByRole("button", { name: "Edit entry of 1 points" }).click();
  await page.getByLabel("Points", { exact: true }).fill("7");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("+7")).toBeVisible();
  await page.getByRole("button", { name: "Delete entry of 7 points" }).click();
  await expect(page.getByText("No study entries yet.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("+7")).toBeVisible();
});

test("backup export then import round-trips", async ({ page }) => {
  await open(page, "/s/dsa");
  await page.getByRole("button", { name: "Arrays", exact: true }).click();
  await page.getByRole("button", { name: "Record a study session for Two Sum (+1)" }).click();

  await goTo(page, "Settings");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup (JSON)" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^placement-tracker-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  const path = await download.path();
  const backup = JSON.parse(readFileSync(path!, "utf8"));
  expect(backup.data.entries).toHaveLength(1);
  await expect(page.getByText(/Last backup:/)).toBeVisible();

  await page.getByRole("button", { name: "Reset all data…" }).click();
  await page.getByLabel(/Type/).fill("RESET");
  await page.getByRole("button", { name: "Erase everything" }).click();
  await goTo(page, "Home");
  await expect(page.getByText("Nothing recorded yet")).toBeVisible();

  await goTo(page, "Settings");
  await page.locator("#import-file").setInputFiles(path!);
  await expect(page.getByText(/contains 1 entry/)).toBeVisible();
  await page.getByRole("button", { name: "Replace my data" }).click();
  await expect(page.locator(".topbar__overall")).toContainText("1");
});

test("analytics reflect real data", async ({ page }) => {
  await open(page, "/s/aptitude");
  await page.getByRole("button", { name: "Quantitative Aptitude", exact: true }).click();
  await page.getByRole("button", { name: "Record a study session for Number System (+1)" }).click();
  await goTo(page, "Progress / Analytics");
  await expect(page.getByRole("heading", { name: "Points by section" })).toBeVisible();
  await expect(page.getByText("Number System").first()).toBeVisible();
  await expect(page.locator(".recharts-wrapper").first()).toBeVisible();
});

test("theme toggle persists across reloads", async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.getByRole("button", { name: /Switch to (dark|light) theme/ }).click();
  const after = await page.evaluate(() => document.documentElement.dataset.theme);
  expect(after).not.toBe(before);
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(after);
});

test("layout adapts: no sideways scrolling on this viewport", async ({ page }) => {
  await open(page, "/s/dsa");
  await page.getByRole("button", { name: "Expand all" }).click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  if (isMobile(page)) {
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  }
});

test("data stays private: the app makes no network requests to other sites", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "localhost" && !r.url().startsWith("data:")) external.push(r.url());
  });
  await open(page);
  await goTo(page, "Aptitude");
  await page.getByRole("button", { name: "Quantitative Aptitude", exact: true }).click();
  await page.getByRole("button", { name: "Record a study session for Number System (+1)" }).click();
  expect(external).toEqual([]);
});
