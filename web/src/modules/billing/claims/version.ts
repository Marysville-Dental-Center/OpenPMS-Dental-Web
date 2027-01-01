// SPDX-License-Identifier: AGPL-3.0-or-later
import { ask } from "../../../api/client";

/** The lists of claims have no version in them, and some saves want one: read it before the question, and the save goes by what was asked about. */
export const versionOfClaim = async (ClaimNum: number): Promise<string> =>
  (await ask("getClaimEdit", { Path: { ClaimNum } })).data.Claim.ETag;
