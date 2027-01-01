// SPDX-License-Identifier: AGPL-3.0-or-later
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { loadTables } from "./api/tables";
import { Frame } from "./app/Frame";

// Beside the frame, from the first moment on. Whoever needs them asks again, should they not come.
loadTables().catch(() => {});

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no element with the id root");
createRoot(root).render(
  <StrictMode>
    <Frame />
  </StrictMode>,
);
