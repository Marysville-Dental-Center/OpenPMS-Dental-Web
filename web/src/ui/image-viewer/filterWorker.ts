// SPDX-License-Identifier: AGPL-3.0-or-later
// Calculates the filters beside the page, so that it answers meanwhile. It keeps one image, as the page sends each only once.
import { type Filters, filterOf } from "./filters";
import type { ViewerImage } from "./image";
import type { GrayWindow } from "./window";

export type Job = { image: ViewerImage | null; window: GrayWindow; filters: Filters };

let filter: ReturnType<typeof filterOf> | null = null;
addEventListener("message", ({ data }: MessageEvent<Job>) => {
  if (data.image) filter = filterOf(data.image);
  if (filter) postMessage(filter(data.window, data.filters));
});
