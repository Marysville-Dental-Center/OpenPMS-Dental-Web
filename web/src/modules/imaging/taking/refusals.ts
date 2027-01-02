// SPDX-License-Identifier: AGPL-3.0-or-later
// Why a series couldn't be begun, and what one does about it (docs/web-server.md, "Taking X-rays"). Nothing was exposed in any of these.
import { ApiError } from "../../../api/client";
import { troubleOf } from "../../../app/problems";

const TEST = "The sensor is tested in the helper's window on this computer.";
const words: Record<string, string> = {
  no_helper: "No helper is paired with this browser.",
  helper_not_connected:
    "The helper of this computer isn't connected. Look for its sign beside the clock, and start it if it isn't there.",
  helper_must_update: "The helper on this computer is too old. It has to be updated first.",
  helper_busy: "X-rays are being taken on this computer already, perhaps in another window or by another person.",
  patient_deleted: "This patient was deleted.",
  mount_of_other_patient: "This mount belongs to another patient now. Choose another.",
  slot_taken: "A slot of this mount was filled meanwhile. Press Start once more.",
  not_a_sensor: "This device is no sensor.",
  device_elsewhere: "This sensor is set up for another computer.",
  device_without_source: "Nobody has chosen the sensor's software for this device yet.",
  settings_not_shared: "The settings of this sensor are only in the Windows app on that computer.",
  settings_unreadable: "The settings of this sensor can't be read.",
  settings_not_checked: "The settings of this sensor were changed since it was tested.",
  settings_of_its_software: "This sensor needs settings of its own software, which the helper can't set.",
  not_tested: "This sensor hasn't been tested with the helper yet.",
  category_missing: "Choose a category first.",
  unknown_slot: "This mount has changed. Press Start once more.",
  how_many_slots: "This mount has no empty slot, or too many.",
};
const withTest = new Set(["settings_not_checked", "not_tested"]);

export function refusalOf(error: unknown): string {
  const known = error instanceof ApiError ? words[error.code] : undefined;
  if (known) return withTest.has((error as ApiError).code) ? `${known} ${TEST}` : known;
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ").replace("..", ".");
}

/**
 * The same for the security log: only words that stand here. What the API or the sensor's software said may have a name in it, so of a code
 * that isn't known here only the code goes along.
 */
export function refusalForLog(error: unknown): string {
  const code = error instanceof ApiError ? error.code : "";
  const safe = /^[a-z][a-z0-9_]{0,59}$/.test(code) ? code : "unknown";
  return words[code] ?? `The series was refused (${safe}).`;
}

/** An order that didn't come to the helper, in words. */
export function notToldOf(error: unknown): string {
  const code = error instanceof ApiError ? error.code : "";
  if (code === "helper_not_told")
    return "The helper couldn't be told, so nothing has changed. Use its window on this computer.";
  if (code === "no_series")
    return "The web server doesn't know this series any more. Use the helper's window on this computer.";
  return refusalOf(error);
}
