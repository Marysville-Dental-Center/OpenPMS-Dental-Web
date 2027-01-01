// SPDX-License-Identifier: AGPL-3.0-or-later

import { type Models, readModels } from "./models";
import teethUrl from "./teeth.bin?url";

let loading: Promise<Models> | null = null;

/** The models, fetched once for all charts of the page. After a failure the next call tries again. */
export function loadModels(): Promise<Models> {
  loading ??= fetchModels().catch((reason: unknown) => {
    loading = null;
    throw reason;
  });
  return loading;
}

async function fetchModels(): Promise<Models> {
  const answer = await fetch(teethUrl);
  if (!answer.ok) throw new Error(`The tooth models could not be loaded: ${answer.status}`);
  if (!answer.body) throw new Error("The tooth models are empty");
  // The file is packed itself, as not every server packs what it sends.
  return readModels(await new Response(answer.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}
