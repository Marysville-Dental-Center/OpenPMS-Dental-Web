// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether the server can something that an earlier one couldn't. Before it is known, and where it isn't listed, the answer is no.
import { useApi } from "../../app/data";
import { hasFeature } from "../../app/picking/server";
import type { Blocked } from "../../ui/Button";

export const useCan = (path: string, feature: string): boolean =>
  hasFeature(useApi("getCapabilities", {}).data?.data.Parts ?? [], path, feature);

/** For a tool that is offered only with what this feature stands for: closed without it, and until it is known. */
export function useOnlyWith(path: string, feature: string): Blocked {
  const { data, error } = useApi("getCapabilities", {});
  if (!data) return { why: error ? "What this server can couldn't be read." : "One moment." };
  return hasFeature(data.data.Parts, path, feature) ? {} : { why: "This comes with a later version of the server." };
}
