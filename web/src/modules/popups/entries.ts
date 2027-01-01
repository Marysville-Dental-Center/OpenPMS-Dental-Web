// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of the family's list: its popups, and what automations have said in the last ten minutes, in the order of the window or by one of
// its columns (FormPopupsForFam).
import { useQuieted } from "../../app/automations/useAutomations";
import { useLists } from "../../app/lists";
import { nameOf, usePatients } from "../../app/patient";
import { levelNames, type Row } from "./rules";
import { lastSeen } from "./seen";

export interface Entry {
  key: string;
  name: string;
  level: string;
  isDisabled: boolean;
  isDeleted: boolean;
  /** In milliseconds, by this computer's clock. */
  seen: number | null;
  text: string;
  /** Nothing for what an automation said. */
  row?: Row;
}

export interface Said {
  AutomationNum: number;
  PatNum: number;
  at: number;
  name: string;
  trigger: string;
  text: string;
}

/** The automations' popups of the patient's family, without the super family. One whose automation is gone is left out. */
export function useSaid(PatNum: number): readonly Said[] {
  const quieted = useQuieted();
  const automations = useLists("Automations").lists?.Automations;
  const { rows } = usePatients(quieted.length > 0 ? [...new Set([PatNum, ...quieted.map((one) => one.PatNum)])] : []);
  const family = rows?.find((one) => one.PatNum === PatNum)?.Guarantor;
  return quieted.flatMap((one) => {
    const automation = automations?.find(({ AutomationNum }) => AutomationNum === one.AutomationNum);
    const person = rows?.find((row) => row.PatNum === one.PatNum);
    if (!automation || !person || person.Guarantor !== family) return [];
    return [{ ...one, name: nameOf(person), trigger: automation.Autotrigger, text: automation.MessageContent }];
  });
}

/** In the order of the API, which is the window's. The automations' stand after all that come up, and before the disabled ones. */
export function entriesOf(rows: readonly Row[], said: readonly Said[], PatNum: number): readonly Entry[] {
  const popups = rows.map(
    (row): Entry => ({
      key: `${row.PopupNum}`,
      name: nameOf(row),
      level: levelNames[row.PopupLevel ?? "Patient"],
      isDisabled: row.IsOver,
      isDeleted: row.IsArchived === true,
      seen: lastSeen(row.PopupNum ?? 0),
      text: row.Description ?? "",
      row,
    }),
  );
  const automated = said
    .toSorted(
      (one, other) => Number(other.PatNum === PatNum) - Number(one.PatNum === PatNum) || one.PatNum - other.PatNum,
    )
    .map(
      ({ AutomationNum, at, name, trigger, text, ...one }): Entry => ({
        key: `automation ${AutomationNum} ${one.PatNum}`,
        name,
        level: `Auto: ${trigger}`,
        isDisabled: false,
        isDeleted: false,
        seen: at,
        text,
      }),
    );
  return [
    ...popups.filter(({ isDisabled }) => !isDisabled),
    ...automated,
    ...popups.filter(({ isDisabled }) => isDisabled),
  ];
}

/** The columns of the window. */
export const sortColumns = ["Patient", "Level", "Disabled", "Last Viewed", "Deleted", "Popup Message"] as const;
export type SortColumn = (typeof sortColumns)[number];

const words = new Intl.Collator("en-US", { numeric: true });
const comparing: Record<SortColumn, (one: Entry, other: Entry) => number> = {
  Patient: (one, other) => words.compare(one.name, other.name),
  Level: (one, other) => words.compare(one.level, other.level),
  Disabled: (one, other) => Number(one.isDisabled) - Number(other.isDisabled),
  "Last Viewed": (one, other) => (one.seen ?? 0) - (other.seen ?? 0),
  Deleted: (one, other) => Number(one.isDeleted) - Number(other.isDeleted),
  "Popup Message": (one, other) => words.compare(one.text, other.text),
};

/** Those that are alike in the column keep the usual order. */
export function inOrder(entries: readonly Entry[], column: SortColumn | "", isDown: boolean): readonly Entry[] {
  if (!column) return entries;
  const compare = comparing[column];
  return entries.toSorted((one, other) => (isDown ? compare(other, one) : compare(one, other)));
}
