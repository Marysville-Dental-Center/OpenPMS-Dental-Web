// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { readModels } from "./models";

/** For tests only: the file that the page loads, unpacked, read from the folder that the tests run in. */
export function modelFile(): ArrayBuffer {
  return Uint8Array.from(gunzipSync(readFileSync("src/ui/tooth-chart/teeth.bin"))).buffer;
}

export const testModels = readModels(modelFile());
