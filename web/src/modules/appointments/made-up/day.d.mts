// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests that use the made-up day.
type Result = { one: Changed; refusal?: undefined } | { one?: undefined; refusal: { status: number; code: string } };
interface Changed {
  Op: number;
  Pattern: string;
  ProvNum: number;
  ProvHyg: number | null;
  DateTimeAskedToArrive: string | null;
  CodeNums: number[];
  AptNum: number;
  PatNum: number;
  AptDateTime: string;
  ETag: string;
}
export function now(): { day: string; minutes: number };
export function referenceData(names: readonly string[]): readonly object[];
export function period(
  days: { DateFrom: string; DateTo: string; PinnedAptNums?: string; ApptViewNum?: string | undefined },
  patients: readonly object[],
): { Appointments: Changed[] };
export function appointment(AptNum: number): { one: Changed; day: string } | undefined;
export function edit(AptNum: number, patients: readonly object[]): object | undefined;
export function confirm(AptNum: number, Confirmed: number): Changed | undefined;
export function saveEdit(AptNum: number, changes: object): Changed;
export function plain(one: object): object;
export function move(AptNum: number, body: object, etag: string | null): Result;
export function resize(AptNum: number, body: object, etag: string | null): Result;
export function saveWhole(body: object, patients: readonly object[], etag: string | null): object | undefined;
export function isNow(AptNum: number, etag: string | null): boolean;
export const lists: { Operatories: { OperatoryNum: number; ClinicNum: number | null }[]; Clinics?: object[] };
export function saveBlockout(number: number | null, fields: object): { ScheduleNum: number } | null;
