// SPDX-License-Identifier: AGPL-3.0-or-later
// A time pattern: one letter for each step of the book, X while the provider is there, / while not (Appointments.ConvertPatternFrom5, To5).

/** An appointment has its pattern in steps of five minutes; the page shows those of the practice. */
export const fromFives = (pattern: string, step: number): string =>
  [...pattern].filter((_, at) => at % (step / 5) === 0).join("");
export const toFives = (steps: string, step: number): string => [...steps].map((one) => one.repeat(step / 5)).join("");

/** As many steps as the window has room for. */
export const mostSteps = 39;

/** Longer at the end, where the provider isn't there, or shorter. */
export const withLength = (steps: string, length: number): string => {
  const wanted = Math.max(0, Math.min(length, mostSteps));
  return steps.slice(0, wanted).padEnd(wanted, "/");
};

export const turned = (steps: string, at: number): string =>
  [...steps].map((one, index) => (index === at ? (one === "/" ? "X" : "/") : one)).join("");

/** The practice's step in minutes. Anything else counts as five, as in the program. */
export const stepOf = (preference: string): number =>
  [5, 10, 15].includes(Number(preference)) ? Number(preference) : 5;
