// SPDX-License-Identifier: AGPL-3.0-or-later
// Invented people and figures, the same ones each time.

const lastNames = ["Sample", "Example", "Muster", "Demo", "Trial", "Model", "Test", "Specimen", "Pattern", "Draft"];
const firstNames = ["Anna", "Ben", "Carla", "Dan", "Eva", "Finn", "Gina", "Hugo", "Ines", "Jon", "Kira", "Leo"];
const kinds = ["Cleaning", "Filling", "Payment", "Adjustment", "Claim", "Exam", "Crown"];

export interface Entry {
  id: number;
  date: string;
  patient: string;
  tooth: string;
  kind: string;
  text: string;
  provider: string;
  /** In cents */
  charge: number;
  credit: number;
  balance: number;
  note: string | undefined;
}

const pick = <T>(list: readonly T[], number: number): T => list[number % list.length] as T;

export function entries(count: number): readonly Entry[] {
  let seed = 7;
  const next = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  let balance = 0;
  return Array.from({ length: count }, (_, index) => {
    const kind = pick(kinds, next(97));
    const isCredit = kind === "Payment" || kind === "Adjustment";
    const amount = (next(900) + 20) * 100 + next(4) * 25;
    balance += isCredit ? -amount : amount;
    const day = new Date(Date.UTC(2015, 0, 5 + Math.floor((index * 4300) / count)));
    return {
      id: index + 1,
      date: day.toISOString().slice(0, 10),
      patient: `${pick(lastNames, next(83))}, ${pick(firstNames, next(89))}`,
      tooth: isCredit || kind === "Cleaning" ? "" : String(next(32) + 1),
      kind,
      text: isCredit
        ? `${kind} ${1000 + next(9000)}`
        : `${kind} ${pick(["upper left", "lower right", "both sides"], next(31))}`,
      provider: pick(["Dr. Example", "Riley", "Sam"], next(41)),
      charge: isCredit ? 0 : amount,
      credit: isCredit ? amount : 0,
      balance,
      note:
        next(9) === 0
          ? "Asked to be called before the next visit. Prefers mornings, and the second chair because of the window."
          : undefined,
    };
  });
}
