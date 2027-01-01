// SPDX-License-Identifier: AGPL-3.0-or-later
// What is selected together with a row (docs/pages/account.md, 4.1): a claim with its payments and procedures, a payment with what it paid.
import type { Key } from "../../ui/grid/select";
import type { Entry } from "./entry-words";
import type { LedgerRow } from "./ledger";

const claimOf = (entry: Entry): number => entry.Claim?.ClaimNum || entry.InsPayment?.ClaimNum || 0;

export class Linked {
  readonly #entries = new Map<Key, Entry>();
  readonly #by = new Map<string, Key[]>();

  /** Of the rows that show: what one doesn't see isn't selected. */
  constructor(rows: readonly LedgerRow[]) {
    for (const { key, entry, isBelow } of rows) {
      if (!entry || isBelow) continue;
      this.#entries.set(key, entry);
      const { Procedure, Adjustment, Payment } = entry;
      this.#note("claim", claimOf(entry), key);
      this.#note("procedure", Procedure?.ProcNum, key);
      this.#note("lab", Procedure?.ProcNumLab, key);
      this.#note("adjustment", Adjustment?.AdjNum, key);
      this.#note("payment", Payment?.PayNum, key);
    }
  }

  #note(kind: string, number: number | undefined, key: Key) {
    if (!number) return;
    const keys = this.#by.get(`${kind} ${number}`);
    if (keys) keys.push(key);
    else this.#by.set(`${kind} ${number}`, [key]);
  }

  #rows(kind: string, ...numbers: readonly number[]): readonly Key[] {
    return numbers.flatMap((number) => this.#by.get(`${kind} ${number}`) ?? []);
  }

  entry(key: Key): Entry | undefined {
    return this.#entries.get(key);
  }

  /** The row itself is among them. */
  of(key: Key): readonly Key[] {
    const entry = this.#entries.get(key);
    if (!entry) return [key];
    const { Procedure, Payment, ProcNums = [], AdjNums = [] } = entry;
    const ofClaim = this.#rows("claim", claimOf(entry));
    const whole = [entry, ...ofClaim.map((one) => this.#entries.get(one))];
    const lab = Procedure?.ProcNumLab ?? 0;
    return [
      key,
      ...ofClaim,
      ...(Payment ? this.#rows("payment", Payment.PayNum) : []),
      ...this.#rows("procedure", ...(ofClaim.length > 0 ? whole.flatMap((one) => one?.ProcNums ?? []) : ProcNums)),
      ...(Payment || entry.PayPlan ? this.#rows("adjustment", ...AdjNums) : []),
      ...(lab ? [...this.#rows("procedure", lab), ...this.#rows("lab", lab)] : []),
      ...(Procedure ? this.#rows("lab", Procedure.ProcNum) : []),
    ];
  }

  /**
   * The selection after the grid has changed it. `isToggle`: with Ctrl or a box. Then only what was added brings its rows along, and what
   * was taken away goes alone.
   */
  select(before: ReadonlySet<Key>, now: ReadonlySet<Key>, isToggle: boolean): ReadonlySet<Key> {
    const all = new Set(now);
    for (const key of now) if (!isToggle || !before.has(key)) for (const one of this.of(key)) all.add(one);
    return all;
  }

  /** The rows of a claim, for an address that names one. */
  claim(ClaimNum: number): readonly Key[] {
    const [first] = this.#rows("claim", ClaimNum);
    return first === undefined ? [] : [...new Set(this.of(first))];
  }

  /** What is still there after the account was read again. */
  still(selected: ReadonlySet<Key>): ReadonlySet<Key> {
    const left = [...selected].filter((key) => this.#entries.has(key));
    return left.length === selected.size ? selected : new Set(left);
  }

  /** The payment plans whose charges or credits are selected. */
  payPlans(selected: ReadonlySet<Key>): ReadonlySet<number> {
    return new Set([...selected].flatMap((key) => this.#entries.get(key)?.PayPlan?.PayPlanNum || []));
  }
}
