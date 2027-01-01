// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";

/** The mount of an image. The pages that show one of a mount read it anyway; nothing is asked for here. */
export function useMountOf({ Document, Place }: Pick<Schemas["DocumentView"], "Document" | "Place">) {
  const inputs = { Path: { MountNum: Place?.MountNum ?? 0 } };
  return useApi("getMountView", inputs, { shown: { PatNums: [Document.PatNum ?? 0] }, isOn: false }).data?.data;
}
