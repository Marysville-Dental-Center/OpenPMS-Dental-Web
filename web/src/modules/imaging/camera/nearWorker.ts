// SPDX-License-Identifier: AGPL-3.0-or-later
// Compares beside the page, so that the live picture and the buttons never wait for it.
import { type Edges, edgesOf, type Found, type Gray, nearest } from "./near";

/** `earlier` comes once, `live` with each look. */
export type Job = { earlier: Gray } | { live: Gray; last: Found | null };

let earlier: Edges | null = null;
addEventListener("message", ({ data }: MessageEvent<Job>) => {
  if ("earlier" in data) earlier = edgesOf(data.earlier);
  else if (earlier) postMessage(nearest(earlier, edgesOf(data.live), data.last));
});
