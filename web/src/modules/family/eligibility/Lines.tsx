// SPDX-License-Identifier: AGPL-3.0-or-later
// The lines of a payer's answer in a table: what it says, what the plan has now, what it would have, and the raw text behind a click.
import { type ReactNode, useState } from "react";
import { type Blocked, Button } from "../../../ui/Button";
import { CheckField } from "../../../ui/Field";
import { informations, insurances, levels, periods, quantities, services } from "./codes";
import styles from "./Eligibility.module.css";
import { at, linksIn, readable, type Segment } from "./x12";

export interface Row {
  key: string;
  what: string;
  value: string;
  notes?: readonly string[];
  before?: string;
  after?: string;
  /** Small, below what the plan has now. */
  hint?: string | undefined;
  /** What can be done with it beside a tick: "Change the benefit". */
  acts?: readonly (Blocked & { text: string; onPress: () => void })[];
  /** It has a box. */
  canTake?: boolean;
  /** Why it has none. */
  why?: string | null;
  raw?: readonly Segment[];
  /** What can't be read shows its raw text at once. */
  isOpen?: boolean;
}

const meanings: readonly (readonly [element: number, codes: Readonly<Record<string, { text: string } | string>>])[] = [
  [1, informations],
  [2, levels],
  [3, services],
  [4, insurances],
  [6, periods],
  [9, quantities],
];
const names = [
  "",
  "About",
  "For whom",
  "Kind of work",
  "Kind of insurance",
  "Plan",
  "Period",
  "Amount",
  "Percentage",
  "What is counted",
  "Number",
  "Authorization",
  "Network",
  "Procedure",
];
const meaning = (segment: Segment, element: number): string => {
  const codes = meanings.find(([one]) => one === element)?.[1];
  const found = codes && Object.hasOwn(codes, at(segment, element)) ? codes[at(segment, element)] : undefined;
  return typeof found === "string" ? found : (found?.text ?? "");
};

function Raw({ segments }: { segments: readonly Segment[] }) {
  const [main = []] = segments;
  return (
    <div className={styles.raw}>
      {segments.map((one, place) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they never change their order
        <div key={place}>
          <code>{one.map(readable).join("*")}</code>
          {linksIn(one).map((link) => (
            <div key={link}>
              <a href={link} target="_blank" rel="noreferrer">
                {link}
              </a>
            </div>
          ))}
        </div>
      ))}
      <table>
        <thead>
          <tr>
            <th scope="col">Part</th>
            <th scope="col">Raw</th>
            <th scope="col">Description</th>
          </tr>
        </thead>
        <tbody>
          {names.map((name, element) =>
            element > 0 && at(main, element) ? (
              <tr key={name}>
                <th scope="row">{`${element} ${name}`}</th>
                <td>{readable(at(main, element))}</td>
                <td>{meaning(main, element)}</td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
    </div>
  );
}

function Said({ row }: { row: Row }) {
  const [isOpen, setOpen] = useState(row.isOpen ?? false);
  return (
    <>
      <span className={styles.what}>{row.what}</span>
      {row.value && <div>{row.value}</div>}
      {row.notes?.map((note) => (
        <div key={note} className={styles.quiet}>
          {note}
        </div>
      ))}
      {row.why && <div className={styles.quiet}>{row.why}</div>}
      {(row.raw || row.acts) && (
        <div className={styles.acts}>
          {row.raw && (
            <Button kind="link" aria={{ "aria-expanded": isOpen }} onPress={() => setOpen(!isOpen)}>
              {isOpen ? "Hide raw text" : "Raw text"}
            </Button>
          )}
          {row.acts?.map(({ text, ...act }) => (
            <Button key={text} kind="link" {...act}>
              {text}
              <span className="only-read">{` for ${row.what}`}</span>
            </Button>
          ))}
        </div>
      )}
      {isOpen && row.raw && <Raw segments={row.raw} />}
    </>
  );
}

export function LineTable({
  label,
  rows,
  ticked,
  onTick,
  blocked,
}: {
  label: string;
  rows: readonly Row[];
  /** With it each line that can be taken over has a box, and before and after. */
  ticked?: ReadonlySet<string>;
  onTick?: (key: string, isOn: boolean) => void;
  /** Nobody may tick now. */
  blocked?: boolean;
}) {
  const has = ticked && onTick;
  const cell = (name: string, children: ReactNode) => <td data-name={name}>{children}</td>;
  return (
    <table className={`${styles.table} ${has ? styles.hasBoxes : ""}`} aria-label={label}>
      <thead>
        <tr>
          {has && (
            <th scope="col" className={styles.box}>
              <span className="only-read">Take over</span>
            </th>
          )}
          <th scope="col">The answer</th>
          {has && <th scope="col">Before</th>}
          {has && <th scope="col">After</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} data-ticked={(row.canTake && ticked?.has(row.key)) || undefined}>
            {has && (
              <td className={styles.box}>
                {row.canTake && (
                  <CheckField
                    label={`Take over ${row.what}, ${row.value}`}
                    labelHidden
                    checked={ticked.has(row.key)}
                    readOnly={blocked ?? false}
                    onChange={(isOn) => onTick(row.key, isOn)}
                  />
                )}
              </td>
            )}
            <th scope="row">
              <Said row={row} />
            </th>
            {has &&
              cell(
                "Before",
                <>
                  {row.before}
                  {row.hint && <div className={styles.quiet}>{row.hint}</div>}
                </>,
              )}
            {has && cell("After", row.after)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
