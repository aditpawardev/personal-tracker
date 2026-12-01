import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import { App } from "./App";
import { StoreProvider } from "./state/store";
import { UiProvider } from "./state/ui";
import { getBrowserStorage } from "./storage/storage";
import "./styles/app.css";

const storage = getBrowserStorage();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UiProvider storage={storage}>
      <StoreProvider storage={storage}>
        <HashRouter>
          <App />
        </HashRouter>
      </StoreProvider>
    </UiProvider>
  </StrictMode>,
);
