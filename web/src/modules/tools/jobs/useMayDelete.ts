// SPDX-License-Identifier: AGPL-3.0-or-later
import { useApi } from "../../../app/data";
import { hasFeature } from "../../../app/picking/server";

/** Delete All Transfers: with the server that looks at each payment first and says before how many they are. */
export const useMayDelete = (): boolean =>
  hasFeature(
    useApi("getCapabilities", {}).data?.data.Parts ?? [],
    "/workflow/billingcharges/FamilyBalancer",
    "TransfersChecked",
  );
