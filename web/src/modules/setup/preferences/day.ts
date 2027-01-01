// SPDX-License-Identifier: AGPL-3.0-or-later
// The day that stands before a time of the day when it is stored. Nobody reads it.
const two = (number: number) => String(number).padStart(2, "0");
export function dayIn(now = new Date()): string {
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
