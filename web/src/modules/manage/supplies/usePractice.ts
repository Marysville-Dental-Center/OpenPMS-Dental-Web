// SPDX-License-Identifier: AGPL-3.0-or-later
// What all parts of Supply Inventory need: the suppliers, the categories, and whether stock is tracked.
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import { isTracking, type Supplier } from "./words";

const none: readonly Supplier[] = [];

export function usePractice() {
  const { lists, error, refetch } = useLists("Defs", "ForkSettings", "Userods");
  // The suppliers come with any read of the supplies; here without a supply.
  const answer = useApi("listSuppliesShown", { Query: { Parts: ["Suppliers"], Limit: 0 } });
  const suppliers = answer.data?.data.Suppliers ?? none;
  return {
    isThere: lists !== undefined && answer.data !== undefined,
    error: lists && answer.data ? null : (error ?? answer.error),
    retry: () => {
      refetch();
      void answer.refetch();
    },
    suppliers,
    defs: lists?.Defs ?? [],
    users: lists?.Userods ?? [],
    categories: defsOf(lists?.Defs ?? [], "SupplyCats"),
    isTracking: isTracking(lists?.ForkSettings ?? []),
  };
}
export type Practice = ReturnType<typeof usePractice>;
