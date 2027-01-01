// SPDX-License-Identifier: AGPL-3.0-or-later
// Hours as the API writes them ("-1:30:00"), in seconds; and as staff read and type them (TimeSpanExtension, ClockEvents.ParseHours).

/** What is stored where overtime, rate 2 or rate 3 isn't entered by hand. */
export const notEntered = "-01:00:00";

export function secondsOf(text: string | null | undefined): number {
  const found = /^(-?)(\d+):(\d\d):(\d\d)$/.exec(text ?? "");
  if (!found) return 0;
  const size = Number(found[2]) * 3600 + Number(found[3]) * 60 + Number(found[4]);
  return found[1] ? -size : size;
}

const two = (number: number) => String(number).padStart(2, "0");

/** As the API takes it. */
export function toHms(seconds: number): string {
  const size = Math.abs(Math.round(seconds));
  const sign = seconds < 0 && size > 0 ? "-" : "";
  return `${sign}${two(Math.floor(size / 3600))}:${two(Math.floor(size / 60) % 60)}:${two(size % 60)}`;
}

export interface HoursLook {
  /** Preference TimeCardsUseDecimalInsteadOfColon. */
  isDecimal: boolean;
  /** Preference TimeCardShowSeconds. Decimals have none. */
  withSeconds: boolean;
}

/** Hours with two decimals, half of one upward: 1.005 is 1.01, as the payroll files have always had it. */
export function twoPlaces(hours: number): string {
  const size = Math.abs(hours) < 0.001 ? 0 : Math.round(Number(`${Number(Math.abs(hours).toPrecision(15))}e2`)) / 100;
  return `${hours < 0 && size > 0 ? "-" : ""}${size.toFixed(2)}`;
}

/** "-1:30", "1.50". Nothing is rounded but decimals: 1:30:59 is 1:30. In a total `zero` is "0:00"; in a cell nothing stands. */
export function hoursText(seconds: number, { isDecimal, withSeconds }: HoursLook, zero = false): string {
  if (seconds === 0 && !zero) return "";
  if (isDecimal) return twoPlaces(seconds / 3600);
  const size = Math.abs(seconds);
  const sign = seconds < 0 ? "-" : "";
  const text = `${sign}${Math.floor(size / 3600)}:${two(Math.floor(size / 60) % 60)}`;
  return withSeconds ? `${text}:${two(size % 60)}` : text;
}

/** "1:30", "1:30:15", "1.5", "-2". Nothing typed is `null`; what can't be read is `undefined`. */
export function readHours(typed: string): number | null | undefined {
  const text = typed.trim();
  if (!text) return null;
  const clock = /^(-?)(\d{1,3}):([0-5]?\d)(?::([0-5]?\d))?$/.exec(text);
  if (clock) {
    const size = Number(clock[2]) * 3600 + Number(clock[3]) * 60 + Number(clock[4] ?? 0);
    return clock[1] && size > 0 ? -size : size;
  }
  if (!/^-?(\d{1,3}(\.\d*)?|\.\d+)$/.test(text)) return undefined;
  return Math.round(Number(text) * 3600) || 0;
}

/** The hours to save: those stored as long as the text is still what stood there for them, as that shows only minutes or two decimals. */
export function typedOr(typed: string, stored: number, look: HoursLook, zero = false): number | null | undefined {
  return typed === hoursText(stored, look, zero) ? stored : readHours(typed);
}
