// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests that use the made-up day.
interface Changed {
  AptNum: number;
  PatNum: number;
  AptDateTime: string;
  ETag: string;
}
export function now(): { day: string; minutes: number };
export function referenceData(names: readonly string[]): readonly object[];
export function period(
  days: { DateFrom: string; DateTo: string },
  patients: readonly object[],
): { Appointments: Changed[] };
export function appointment(AptNum: number): { one: Changed; day: string } | undefined;
export function edit(AptNum: number, patients: readonly object[]): object | undefined;
export function confirm(AptNum: number, Confirmed: number): Changed | undefined;
export function saveEdit(AptNum: number, changes: object): Changed;
export function plain(one: object): object;
