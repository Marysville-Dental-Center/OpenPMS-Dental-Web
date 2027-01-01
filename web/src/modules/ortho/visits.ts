// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of the ortho chart: what is stored, what was typed since, which rows a tab shows, and what goes to the API (FormOrthoChart in the
// Windows app).
import type { Schemas } from "../../api/types";
import type { Permission, Rights } from "../../app/rights";
import { type Blocked, blockedText } from "../../ui/Button";
import type { Day } from "../../ui/dates";
import { type Stroke, signatureOf } from "../../ui/SignatureBox";
import type { Lists } from "./lists";

/** `IsSignatureValid` comes with the server after 1.0.0; the type goes when the specification has it. */
type Stored = Schemas["OrthoChartRowWhole"] & { IsSignatureValid?: boolean | null };
export type SaveRow = Schemas["OrthoChartRowSave"];

export interface Column {
  /** By this name the values are stored. */
  name: string;
  head: string;
  /** In pixels, as the practice has set it. */
  width: number;
  kind: "text" | "pick" | "provider" | "signature";
  /** Of a pick list. */
  choices: readonly string[];
}
export interface Tab {
  key: number;
  name: string;
  columns: readonly Column[];
}

const columnOf = (field: ReturnType<Lists["fieldsOf"]>[number]): Column => {
  const { Description, DescriptionOverride, ColumnWidth, InternalName, PickList } = field;
  const choices = PickList ? PickList.split(/\r?\n/) : [];
  return {
    name: Description,
    head: DescriptionOverride || Description,
    width: ColumnWidth,
    kind:
      InternalName === "Signature"
        ? "signature"
        : InternalName === "Provider"
          ? "provider"
          : choices.length > 0
            ? "pick"
            : "text",
    choices,
  };
};

export const tabsOf = (lists: Lists): readonly Tab[] =>
  lists.tabs.map(({ OrthoChartTabNum, TabName }) => ({
    key: OrthoChartTabNum,
    name: TabName,
    columns: lists.fieldsOf(OrthoChartTabNum).map(columnOf),
  }));

/** One can sign here: a field of the chart is the signature, on whichever tab. */
export const hasSignature = (lists: Lists): boolean => lists.fields.some((one) => one.InternalName === "Signature");

type Values = Readonly<Record<string, string>>;

export interface Visit {
  /** The number of the row. Below 0: it isn't saved yet. */
  key: number;
  /** In the practice, with its offset: "2026-12-31T00:00:00-08:00"; with a time when somebody gave one. */
  time: string;
  ProvNum: number | null;
  UserNum: number | null;
  isSigned: boolean;
  /** Whether the signature still fits what stands in the row. Null: nobody can tell, as for one from a signature pad. Undefined: the server doesn't say. */
  fits?: boolean | null | undefined;
  values: Values;
}
export const dayOf = ({ time }: Visit): Day => time.slice(0, 10);

/** What was done to a row and isn't saved. */
export interface Change {
  values: Values;
  strokes: readonly Stroke[];
  /** Whose signature that is, when it is somebody else than who is signed in. */
  signer: number | null;
  /** The stored signature is to go. */
  isCleared: boolean;
  isDeleted: boolean;
}
export type Changes = ReadonlyMap<number, Change>;
const nothing: Change = { values: {}, strokes: [], signer: null, isCleared: false, isDeleted: false };

/** A stored signature begins with "0:" or "1:". */
const isSigned = (signature: string | undefined) => (signature ?? "").length > 2;

export const visitsOf = (rows: readonly Stored[]): readonly Visit[] =>
  rows.map((row) => ({
    key: row.OrthoChartRowNum ?? 0,
    time: row.DateTimeService ?? "",
    ProvNum: row.ProvNum ?? null,
    UserNum: row.UserNum ?? null,
    isSigned: isSigned(row.Signature),
    fits: row.IsSignatureValid,
    values: Object.fromEntries(row.Cells.map((cell) => [cell.FieldName ?? "", cell.FieldValue ?? ""])),
  }));

export const newVisit = (key: number, time: string, ProvNum: number | null): Visit => ({
  key,
  time,
  ProvNum,
  UserNum: null,
  isSigned: false,
  values: {},
});

/** What is said of a stored signature. */
export const signedWords = ({ isSigned, fits }: Visit): string | undefined =>
  !isSigned ? undefined : fits === false ? "Signed, but changed since" : "Signed";

/** By their time; those of one time as they were entered, and the new ones behind them. */
export const inTime = (visits: readonly Visit[]): readonly Visit[] =>
  visits.toSorted(
    (one, other) =>
      one.time.localeCompare(other.time) ||
      Number(one.key < 0) - Number(other.key < 0) ||
      Math.abs(one.key) - Math.abs(other.key),
  );

export const textIn = (visit: Visit, change: Change | undefined, name: string): string =>
  change?.values[name] ?? visit.values[name] ?? "";

export const isChanged = (visit: Visit, change: Change | undefined): change is Change =>
  change !== undefined &&
  (change.isDeleted || change.isCleared || change.strokes.length > 0 || Object.keys(change.values).length > 0) &&
  // A new row without anything in it is none.
  (visit.key > 0 || (!change.isDeleted && Object.values(change.values).some(Boolean)));

/** What is typed takes the signature away that was just drawn: it was for other words. */
export function typed(visit: Visit, change: Change = nothing, values: Values): Change {
  const next = { ...change.values, ...values };
  for (const [name, value] of Object.entries(next)) if (value === (visit.values[name] ?? "")) delete next[name];
  return { ...change, values: next, strokes: [], signer: null, isDeleted: false };
}
export const signed = (change: Change = nothing, strokes: readonly Stroke[], signer: number | null): Change => ({
  ...change,
  strokes,
  signer: strokes.length > 0 ? signer : null,
});
export const cleared = (change: Change = nothing): Change => ({ ...change, isCleared: true });

/** Only what stands on this tab is deleted. With nothing left on the others the whole row goes. */
export function deleted(visit: Visit, change: Change = nothing, { columns }: Tab): Change {
  const here = new Set(columns.map(({ name }) => name));
  const left = { ...visit.values, ...change.values };
  const isAll = Object.entries(left).every(([name, value]) => !value || here.has(name));
  if (isAll) return { ...nothing, isDeleted: true };
  const gone = Object.keys(left).filter((name) => here.has(name));
  return typed(visit, change, Object.fromEntries(gone.map((name) => [name, ""])));
}

export interface Range {
  from: Day | null;
  to: Day | null;
}

/** Which rows a tab shows: those with something on it. A row of today shows on each tab, so that one visit stays one row. */
export function showsOn(
  visit: Visit,
  change: Change | undefined,
  { columns }: Tab,
  { known, range, today }: { known: ReadonlySet<string>; range: Range; today: Day },
): boolean {
  const day = dayOf(visit);
  if ((range.from && day < range.from) || (range.to && day > range.to)) return false;
  if (visit.key < 0 || change || day === today) return true;
  // Of fields that the practice no longer has.
  const names = Object.keys(visit.values);
  if (names.length > 0 && !names.some((name) => known.has(name))) return false;
  return columns.some(({ kind, name }) =>
    kind === "provider" ? Boolean(visit.ProvNum) : kind !== "signature" && Boolean(visit.values[name]?.trim()),
  );
}

/** Whether today has its row already, one that shows. */
export const hasToday = (visits: readonly Visit[], known: ReadonlySet<string>, today: Day): boolean =>
  visits.some((visit) => {
    const names = Object.keys(visit.values);
    return dayOf(visit) === today && (names.length === 0 || names.some((name) => known.has(name)));
  });

export const editRights = ["OrthoChartEditFull", "OrthoChartEditUser"] as const satisfies readonly Permission[];

/** Whether this row may be changed: any, or those that one has entered oneself or nobody has signed. Nothing: it may. */
export function whyNotEdit(
  visit: Visit,
  { missing, missingAny }: Pick<Rights, "missing" | "missingAny">,
  { UserNum, canSign }: { UserNum: number; canSign: boolean },
): string | undefined {
  const day = dayOf(visit);
  const isBlocked = (blocked: Blocked) => blockedText(blocked) !== undefined;
  const full = missing("OrthoChartEditFull", { day });
  if (!isBlocked(full)) return undefined;
  const any = missingAny(editRights, { day });
  if (isBlocked(any)) return blockedText(any);
  return !canSign || !visit.isSigned || visit.UserNum === UserNum ? undefined : blockedText(full);
}

/** What is saved: of each changed row only what changed. Nothing: there is nothing to save. */
export function bodyOf(
  visits: readonly Visit[],
  changes: Changes,
  { UserNum, hasSigner }: { UserNum: number; hasSigner: boolean },
): { Rows: SaveRow[]; DeletedRows: number[] } | null {
  const Rows: SaveRow[] = [];
  const DeletedRows: number[] = [];
  for (const visit of visits) {
    const change = changes.get(visit.key);
    if (!isChanged(visit, change)) continue;
    if (change.isDeleted) {
      DeletedRows.push(visit.key);
      continue;
    }
    const signature =
      change.strokes.length > 0 ? signatureOf(change.strokes) : change.isCleared ? { Clear: true } : undefined;
    Rows.push({
      ...(visit.key > 0 ? { OrthoChartRowNum: visit.key } : { DateTimeService: visit.time, ProvNum: visit.ProvNum }),
      Cells: Object.entries(change.values).map(([FieldName, FieldValue]) => ({ FieldName, FieldValue })),
      ...(signature && { Signature: signature }),
      // With a second person in the save each row says whose it is.
      ...(hasSigner && { SignerUserNum: change.signer ?? UserNum }),
    });
  }
  return Rows.length + DeletedRows.length > 0 ? { Rows, DeletedRows } : null;
}

/** A save of which nobody knows whether it was done: what went out, and from what it was made. */
export interface Sent {
  visits: readonly Visit[];
  changes: Changes;
}

/** Which new rows of that save are there now, by their own numbers. */
function numbersIn(sent: Sent, rows: readonly Visit[]): ReadonlyMap<number, number> {
  const before = new Set(sent.visits.map(({ key }) => key));
  const fresh = rows.filter(({ key }) => !before.has(key));
  const numbers = new Map<number, number>();
  for (const visit of sent.visits) {
    const change = sent.changes.get(visit.key);
    if (visit.key > 0 || !isChanged(visit, change)) continue;
    const at = fresh.findIndex((row) => isSameTime(row, visit) && holds(row, change));
    const [found] = at < 0 ? [] : fresh.splice(at, 1);
    if (found) numbers.set(visit.key, found.key);
  }
  return numbers;
}
/** The same moment, however it is written: the server has its own way. */
const isSameTime = (one: Visit, other: Visit): boolean => Date.parse(one.time) === Date.parse(other.time);
const holds = (row: Visit, { values }: Change): boolean =>
  Object.entries(values).every(([name, value]) => (row.values[name] ?? "") === value);

/** Whether the rows, read again since, show that the save was done. False: it wasn't, or it can't be told from them. */
export function isDoneIn(sent: Sent, rows: readonly Visit[]): boolean {
  const numbers = numbersIn(sent, rows);
  return sent.visits.every((visit) => {
    const change = sent.changes.get(visit.key);
    if (!isChanged(visit, change)) return true;
    const row = rows.find((one) => one.key === (numbers.get(visit.key) ?? visit.key));
    if (change.isDeleted) return !row;
    // That somebody has signed anew can't be seen where a signature was before.
    const isSignedNow = change.strokes.length === 0 || (Boolean(row?.isSigned) && !visit.isSigned);
    return row !== undefined && holds(row, change) && isSignedNow && !(change.isCleared && row.isSigned);
  });
}

/**
 * That save was done after all: what is still to be saved then. `rows`: the chart after it. A new row has its number now, so that what was typed
 * in it since goes into it, and not into a second one.
 */
export function afterSent(
  sent: Sent,
  now: Changes,
  rows: readonly Visit[],
): { changes: Changes; numbers: ReadonlyMap<number, number> } {
  const numbers = numbersIn(sent, rows);
  const changes = new Map<number, Change>();
  for (const key of new Set([...sent.changes.keys(), ...now.keys()])) {
    const then = sent.changes.get(key);
    const change = now.get(key);
    if (change === then) continue;
    const number = numbers.get(key) ?? key;
    const row = rows.find((one) => one.key === number);
    if (!row) {
      // A new one since. Otherwise its row is gone with that save.
      if (key < 0 && change) changes.set(key, change);
      continue;
    }
    // Let go since it was sent: a new row isn't wanted, and another one is to be as it was.
    if (!change && key < 0) {
      changes.set(number, { ...nothing, isDeleted: true });
      continue;
    }
    const before = sent.visits.find((one) => one.key === key)?.values ?? {};
    const back = Object.fromEntries(Object.keys(then?.values ?? {}).map((name) => [name, before[name] ?? ""]));
    const next: Change = {
      ...(change ?? nothing),
      values: typed(row, undefined, { ...back, ...change?.values }).values,
      strokes: change && change.strokes !== then?.strokes ? change.strokes : [],
      isCleared: Boolean(change?.isCleared && !then?.isCleared),
    };
    if (isChanged(row, next)) changes.set(number, next);
  }
  return { changes, numbers };
}
/** "9 months 19 days", from the first day of the treatment until today. */
export function spanWords(from: Day, today: Day): string {
  const [y1 = 0, m1 = 1, d1 = 1] = from.split("-").map(Number);
  const [y2 = 0, m2 = 1, d2 = 1] = today.split("-").map(Number);
  let months = (y2 - y1) * 12 + m2 - m1;
  let days = d2 - d1;
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(y2, m2 - 1, 0)).getUTCDate();
  }
  const some = (count: number, word: string) => (count ? [`${count} ${word}${count === 1 ? "" : "s"}`] : []);
  const words = [...some(Math.floor(months / 12), "year"), ...some(months % 12, "month"), ...some(days, "day")];
  return words.join(", ") || "0 days";
}
