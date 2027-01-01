// SPDX-License-Identifier: AGPL-3.0-or-later
import { RouterProvider } from "@tanstack/react-router";
import { type ComponentType, type LazyExoticComponent, lazy, Suspense, useState } from "react";
import "../ui/base.css";
import { AskProvider } from "../ui/Dialog";
import { applyDensity } from "./density";
import { newRouter } from "./router";
import { SessionGate } from "./session";

applyDensity();

/** Pages for those who build: the shared parts with invented data. They aren't in what a practice gets. */
const development: Record<string, LazyExoticComponent<ComponentType>> = import.meta.env.DEV
  ? {
      "/dev/parts": lazy(() => import("./dev/Gallery").then((file) => ({ default: file.Gallery }))),
      "/dev/grid": lazy(() => import("./dev/Grids").then((file) => ({ default: file.Grids }))),
    }
  : {};

/** The whole page: who is signed in, and for them the frame with its addresses. */
export function Frame() {
  const Shown = development[location.pathname];
  if (Shown)
    return (
      <Suspense>
        <Shown />
      </Suspense>
    );
  return (
    <SessionGate>
      <Pages />
    </SessionGate>
  );
}

function Pages() {
  const [router] = useState(() => newRouter());
  return (
    <AskProvider>
      <RouterProvider router={router} />
    </AskProvider>
  );
}
