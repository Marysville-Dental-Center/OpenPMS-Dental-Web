// SPDX-License-Identifier: AGPL-3.0-or-later
// What was changed on the pages of Preferences and isn't saved yet. All pages together are saved at once, as the window does it, and only
// what was changed goes to the server, each with what stood there before.
import { accountPages } from "../account/pages";
import { chartPages } from "../chart/pages";
import { ehrPage } from "../ehr/pages";
import { insurancePages } from "../insurance/pages";
import { managePages } from "../manage/pages";
import { practicePage } from "../practice/page";
import { reminderPages } from "../reminders/pages";
import { formsPages } from "../sheets/pages";
import type { Infos } from "./infos";
import { noLanguage, pages, securityPage } from "./pages";
import { faultOf, type Group, isOn, isSame, marksIn, minutesOf, type Page, type Row, type See, words } from "./rows";

export interface Change {
  value: string;
  /** What was stored when it was changed first; nothing when it was never saved. */
  before: string | null;
}
export type Draft = Readonly<Record<string, Change>>;
export type StoredOf = (row: Row) => string | null;

const rowsOfPage = ({ groups }: Page): readonly Row[] =>
  groups.flatMap(({ rows }) => rows.flatMap((one) => (one.kind === "way" ? [] : [one])));
const hidden = [words(noLanguage, "Indicator that patient has no specified language")];
const byName = new Map(
  [
    ...[
      ...pages,
      securityPage,
      practicePage,
      ehrPage,
      ...[...reminderPages, ...accountPages, ...insurancePages, ...chartPages, ...managePages, ...formsPages].map(
        ({ page }) => page,
      ),
    ].flatMap(rowsOfPage),
    ...hidden,
  ].map((row) => [row.name, row]),
);
export const rowOf = (name: string): Row | undefined => byName.get(name);

/** What counts while nothing is stored. */
export const withoutOf = (row: Row): string => row.without ?? (row.kind === "switch" ? row.off : "");

export const valueNow = (row: Row, draft: Draft, storedOf: StoredOf): string =>
  draft[row.name]?.value ?? storedOf(row) ?? withoutOf(row);

/** Back to what it was is no change any more. */
export function withChange(draft: Draft, row: Row, value: string, storedOf: StoredOf): Draft {
  const { [row.name]: old, ...others } = draft;
  const before = old ? old.before : storedOf(row);
  return isSame(row, value, before ?? withoutOf(row)) ? others : { ...others, [row.name]: { value, before } };
}

/** The settings with their page and their rows, without what isn't shown here. */
export const groupsShown = (page: Page, see: See): readonly Group[] =>
  page.groups
    .filter((group) => group.isShown?.(see) ?? true)
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => !("isApart" in row && row.isApart) && (row.isShown?.(see) ?? true)),
    }))
    .filter(({ rows }) => rows.length > 0);

export const pagesShown = (see: See): readonly Page[] => pages.filter((page) => page.isShown?.(see) ?? true);

/** What is wrong in what was changed. What was wrong before and nobody touched is left as it is. */
export function faultsOf(draft: Draft, see: See): Readonly<Record<string, string>> {
  const faults: Record<string, string> = {};
  for (const [name, { value }] of Object.entries(draft)) {
    const row = rowOf(name);
    const fault = row && (row.isShown?.(see) ?? true) ? faultOf(row, value, see) : null;
    if (fault) faults[name] = fault;
  }
  // These depend on what is chosen beside them: turning it on needs a time, or a folder.
  for (const [box, name] of [
    ["RecurringChargesAutomatedEnabled", "RecurringChargesAutomatedTime"],
    ["RepeatingChargesAutomated", "RepeatingChargesAutomatedTime"],
    ["BillingUseElectronic", "BillingElectStmtUploadURL"],
    ["BillingUseElectronic", "BillingElectStmtOutputPathPos"],
    ["BillingUseElectronic", "BillingElectStmtOutputPathClaimX"],
    ["BillingUseElectronic", "BillingElectStmtOutputPathEds"],
  ] as const) {
    const row = rowOf(name);
    const isNeeded = draft[box] && row && (row.isShown?.(see) ?? true);
    const fault = isNeeded ? faultOf(row, see.now(name), see) : null;
    if (fault) faults[name] = fault;
  }
  return faults;
}

/** What one is asked before it is saved. */
export function questionsOf(draft: Draft, see: See): readonly { text: string; yes: string }[] {
  const asked: { text: string; yes: string }[] = [];
  if (draft.ProcessSigsIntervalInSecs?.value === "0")
    asked.push({
      text: "Disabling the process signal interval prevents the use of kiosks. This should not be done if there are multiple workstations in the office. Proceed?",
      yes: "Proceed",
    });
  const seconds = Number(see.now("ProcessSigsIntervalInSecs"));
  const minutes = Number(see.now("SignalInactiveMinutes"));
  const isTouched = draft.ProcessSigsIntervalInSecs ?? draft.SignalInactiveMinutes;
  if (isTouched && minutes !== 0 && seconds >= 5 + minutes * 60)
    asked.push({
      text: "The inactive signal time is less than or equal to the signal refresh time. This could inadvertently cause signals to not correctly refresh. Continue?",
      yes: "Continue",
    });
  return asked;
}

const timeNames = ["RepeatingChargesAutomatedTime", "RecurringChargesAutomatedTime"] as const;
/** Said, not asked: the two runs should stand in the right order. */
export function timesFault(see: See): string | null {
  const [repeating, recurring] = timeNames.map((name) => minutesOf(see.now(name)));
  const areBoth = see.now("RepeatingChargesAutomated") === "1" && see.now("RecurringChargesAutomatedEnabled") === "1";
  return areBoth && (repeating ?? 0) >= (recurring ?? 0)
    ? "Recurring charges run time is currently set before Repeating charges run time. Consider setting repeating charges to automatically run before recurring charges."
    : null;
}

export interface Saving {
  Items?: { PrefName: string; ValueString: string; ValueOld: string | null }[];
  ProgramSettings?: { SettingKey: string; SettingValue: string; ValueOld: string | null }[];
}

export function savingOf(draft: Draft): Saving {
  const own: NonNullable<Saving["ProgramSettings"]> = [];
  const prefs: NonNullable<Saving["Items"]> = [];
  for (const [name, { value, before }] of Object.entries(draft)) {
    const text = value.trimEnd() === "" ? "" : value;
    if (rowOf(name)?.isOwn) own.push({ SettingKey: name, SettingValue: text, ValueOld: before });
    else prefs.push({ PrefName: name, ValueString: text, ValueOld: before });
  }
  return { ...(prefs.length > 0 && { Items: prefs }), ...(own.length > 0 && { ProgramSettings: own }) };
}

/**
 * Someone else has changed some of the same ones. Those that they set to something else than one wants oneself: about them one is asked.
 * `anew`: everything as if it were changed only now.
 */
export function conflictsIn(draft: Draft, storedOf: StoredOf): { names: readonly string[]; anew: Draft } {
  const names: string[] = [];
  let anew: Draft = {};
  for (const [name, { value, before }] of Object.entries(draft)) {
    const row = rowOf(name);
    if (!row) continue;
    const now = storedOf(row);
    const isTheirs = !isSame(row, now ?? withoutOf(row), before ?? withoutOf(row));
    if (isTheirs && !isSame(row, now ?? withoutOf(row), value)) names.push(name);
    anew = withChange(anew, row, value, storedOf);
  }
  return { names, anew };
}

export const withoutNames = (draft: Draft, names: readonly string[]): Draft =>
  Object.fromEntries(Object.entries(draft).filter(([name]) => !names.includes(name)));

/** "Was: 30" */
export function wordsOf(row: Row, value: string, nameOf: (row: Row, value: string) => string | undefined): string {
  switch (row.kind) {
    case "switch":
      return isOn(row, value) ? "on" : "off";
    case "choice":
      return row.choices.find(([one]) => isSame(row, one, value))?.[1] ?? (value || "nothing");
    case "marks":
      return (
        row.choices
          .filter(([one]) => marksIn(row, value).includes(one))
          .map(([, text]) => text)
          .join(", ") || "none"
      );
    case "text":
      return row.isLong ? "another text" : value || "blank";
    default:
      return nameOf(row, value) ?? (value || "blank");
  }
}

const saidOf = (row: Group["rows"][number], infos: Infos): string =>
  row.kind === "way" ? "" : (infos[row.name]?.join(" ") ?? "");

/** Settings with all the words in their name, their heading or what is said about them, page by page. */
export function findSettings(
  typed: string,
  see: See,
  infos: Infos = {},
): readonly { page: Page; groups: readonly Group[]; count: number }[] {
  const sought = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (sought.length === 0) return [];
  return pagesShown(see).flatMap((page) => {
    const groups = groupsShown(page, see).flatMap((group) => {
      const rows = group.rows.filter((row) =>
        sought.every((word) => `${row.text} ${group.title} ${saidOf(row, infos)}`.toLowerCase().includes(word)),
      );
      return rows.length > 0 ? [{ ...group, rows }] : [];
    });
    const count = groups.reduce((sum, { rows }) => sum + rows.length, 0);
    return count > 0 ? [{ page, groups, count }] : [];
  });
}
