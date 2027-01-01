// SPDX-License-Identifier: AGPL-3.0-or-later
import { lazy, Suspense } from "react";
import "../ui/base.css";

const Gallery = import.meta.env.DEV
  ? lazy(() => import("./dev/Gallery").then((file) => ({ default: file.Gallery })))
  : null;

/** What stands around every page. So far only the name. */
export function Frame() {
  if (Gallery && location.pathname === "/dev/parts")
    return (
      <Suspense>
        <Gallery />
      </Suspense>
    );
  return (
    <main>
      <h1>Open PMS - Dental</h1>
      <p>Nothing here yet.</p>
    </main>
  );
}
