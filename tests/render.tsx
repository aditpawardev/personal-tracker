import { cleanup, render } from "@testing-library/react";
import { HashRouter } from "react-router-dom";
import { App } from "../src/App";
import { StoreProvider } from "../src/state/store";
import { UiProvider } from "../src/state/ui";
import type { StorageLike } from "../src/storage/storage";

export class FakeStorage implements StorageLike {
  map = new Map<string, string>();
  /** When set, every write throws this error name (e.g. "QuotaExceededError"). */
  failWrites: string | null = null;
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    if (this.failWrites) throw Object.assign(new Error("simulated storage failure"), { name: this.failWrites });
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

export function renderApp(options: { storage?: FakeStorage; route?: string } = {}) {
  const storage = options.storage ?? new FakeStorage();
  window.location.hash = `#${options.route ?? "/"}`;
  const utils = render(
    <UiProvider storage={storage}>
      <StoreProvider storage={storage}>
        <HashRouter>
          <App />
        </HashRouter>
      </StoreProvider>
    </UiProvider>,
  );
  return { storage, ...utils };
}

export { cleanup };
