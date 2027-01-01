// SPDX-License-Identifier: AGPL-3.0-or-later
// One of the practice's lists is read again after a save of one's own, before one goes on with it. What others change says the stream.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { ListName } from "../../../app/lists";

export function useListAgain(name: ListName): () => Promise<void> {
  const memory = useQueryClient();
  return useCallback(() => memory.invalidateQueries({ queryKey: ["getReferenceData", name] }), [memory, name]);
}
