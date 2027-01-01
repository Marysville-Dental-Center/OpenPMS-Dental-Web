// SPDX-License-Identifier: AGPL-3.0-or-later
// A scanned code: first as a barcode, then as a catalog number, among all supplies, hidden ones too (Supplies.GetByScan).
import { ask } from "../../../api/client";

/** The numbers of the supplies that have it, those that aren't hidden first. */
export async function findScanned(code: string): Promise<readonly number[]> {
  const { data } = await ask("listSupplies", { Query: { Scan: code, Limit: 100 } });
  return data.Items.flatMap(({ SupplyNum }) => (SupplyNum ? [SupplyNum] : []));
}
export const unknownCode = (code: string): string => `No supply has this barcode or catalog number: ${code}`;
