// SPDX-License-Identifier: AGPL-3.0-or-later
// One of a list of the practice, which may be thousands: one types a part of its name or its number.
import { useMemo, useState } from "react";
import { FindField } from "../../../ui/FindField";

export interface Pickable {
  num: number;
  text: string;
  /** Quiet, behind it: the number, a city. */
  about?: string;
  /** Stands last, and says so. */
  isHidden?: boolean;
}

const most = 40;
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean);

export function findRows(rows: readonly Pickable[], typed: string): readonly Pickable[] {
  const asked = wordsOf(typed);
  return rows
    .filter(({ num, text, about = "" }) => {
      const own = [String(num), ...wordsOf(text), ...wordsOf(about)];
      return asked.every((word) => own.some((one) => one.startsWith(word)));
    })
    .sort(
      (one, other) =>
        Number(one.isHidden ?? false) - Number(other.isHidden ?? false) ||
        one.text.localeCompare(other.text, "en") ||
        one.num - other.num,
    );
}

export function RowField({
  label,
  rows,
  value,
  readOnly,
  onChange,
}: {
  label: string;
  rows: readonly Pickable[];
  value: number | null;
  readOnly: boolean;
  onChange: (num: number | null) => void;
}) {
  const [typed, setTyped] = useState("");
  const found = useMemo(() => findRows(rows, typed), [rows, typed]);
  const now = rows.find(({ num }) => num === value);
  return (
    <FindField
      label={label}
      value={now ? value : null}
      text={now?.text ?? ""}
      none="Choose"
      readOnly={readOnly}
      found={found.slice(0, most).map(({ num, text, about, isHidden }) => ({
        value: num,
        text,
        about: [about, isHidden && "hidden"].filter(Boolean).join(" · "),
      }))}
      search={{
        onType: setTyped,
        isCurrent: true,
        says:
          found.length === 0
            ? "Nothing found."
            : found.length > most
              ? `The first ${most} of ${found.length}. Type more of the name.`
              : `${found.length} found`,
      }}
      onChange={onChange}
    />
  );
}
