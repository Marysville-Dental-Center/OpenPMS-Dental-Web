// SPDX-License-Identifier: AGPL-3.0-or-later
import { ApiError } from "../../api/client";
import { permissionName } from "../../app/rights";
import type { Screen } from "../../app/saving";

export const listOf = (PatNum: number): Screen<"getPatientForms"> => ({
  name: "getPatientForms",
  inputs: { Path: { PatNum } },
});

/** Why nobody is shown, where trying again won't help. */
export function refusedText(error: unknown): { title: string; text: string } | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === "patient_archived")
    return {
      title: "This patient is archived",
      text: `You need the permission "${permissionName("ArchivedPatientSelect")}".`,
    };
  if (error.status === 404)
    return { title: "There is no such patient", text: "The number in the address may be wrong." };
  return null;
}
