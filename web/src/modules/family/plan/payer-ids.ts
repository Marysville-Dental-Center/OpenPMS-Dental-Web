// SPDX-License-Identifier: AGPL-3.0-or-later
// Payers and their electronic IDs, found by any words of the name or the beginning of the ID.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export interface FoundID {
  id: string;
  name: string;
}
const most = 200;

export function findIDs(
  typed: string,
  ids: readonly Pick<ListRows["ElectIDs"], "PayorID" | "CarrierName">[],
  payers: readonly Pick<Schemas["ClearinghousePayer"], "Name" | "PayerIds">[],
): readonly FoundID[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const all = [
    ...payers.flatMap(({ Name, PayerIds }) => PayerIds.map((id) => ({ id, name: Name }))),
    ...ids.map(({ PayorID, CarrierName }) => ({ id: PayorID, name: CarrierName })),
  ];
  const seen = new Set<string>();
  return all
    .filter(({ id, name }) => {
      const key = `${id} ${name}`.toLowerCase();
      if (!id || seen.has(key)) return false;
      seen.add(key);
      return (
        words.every((word) => name.toLowerCase().includes(word)) ||
        id.toLowerCase().startsWith(typed.trim().toLowerCase())
      );
    })
    .toSorted((one, other) => one.name.localeCompare(other.name))
    .slice(0, most);
}
