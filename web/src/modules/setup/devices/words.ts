// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared devices of the front desk in words (FrontDeskText of the Windows app).
import type { Schemas } from "../../../api/types";

export type Device = Schemas["FrontdeskDevice"];
export type Role = Schemas["FrontdeskRole"];
export type Session = Schemas["FrontdeskSession"];

export const roles: readonly { value: Role; text: string }[] = [
  { value: "StaffSessions", text: "Staff sign-in" },
  { value: "CheckIn", text: "Patient check-in" },
  { value: "TimeClock", text: "Time clock" },
];
export const rolesText = (of: readonly Role[]): string =>
  roles
    .filter(({ value }) => of.includes(value))
    .map(({ text }) => text)
    .join(", ");

export const whoIs = ({ StaffName, EmployeeName, FirstName }: Session): string =>
  // A patient is named by the first name alone, as the device shows it.
  FirstName ? `${FirstName}${StaffName ? ` with ${StaffName}` : ""}` : (StaffName ?? EmployeeName ?? "");

export const kindText = ({ Kind, Mode }: Session): string =>
  Kind === "DeviceStaff"
    ? "Staff"
    : Kind === "DeviceEmployee"
      ? "Time clock"
      : Mode === "Chairside"
        ? "Patient, chairside"
        : "Patient check-in";

/** Those that are off stand at the end. */
export const inOrder = (all: readonly Device[], withRevoked: boolean): readonly Device[] =>
  all
    .filter(({ State }) => withRevoked || State !== "Revoked")
    .toSorted(
      (one, other) =>
        Number(one.State === "Revoked") - Number(other.State === "Revoked") ||
        one.Name.localeCompare(other.Name, "en-US"),
    );

export const deviceFault = (
  { Name, Roles }: { Name: string; Roles: readonly Role[] },
  isNew: boolean,
): string | null =>
  !isNew && !Name.trim()
    ? "The device needs a name."
    : Roles.length === 0
      ? "Choose at least one role for the device."
      : null;
