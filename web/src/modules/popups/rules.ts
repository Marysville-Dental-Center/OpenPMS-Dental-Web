// SPDX-License-Identifier: AGPL-3.0-or-later
// The notes that come up when a patient is opened: which of them, for how long they stay away, and what a new one needs
// (FormPopupDisplay, FormPopupsForFam and FrmPopupEdit of the Windows app).
import type { Operations, Schemas } from "../../api/types";
import { type Day, shortDate } from "../../ui/dates";

export type Popup = Schemas["Popup"];
export type Row = Schemas["FamilyPopups"]["Items"][number];
export type Level = Schemas["EnumPopupLevel"];

/** Until when a popup stays away in this window. Nothing of it is stored: who loads the page again sees it again. */
export class Silences {
  readonly #until = new Map<number, number>();

  /** Times in milliseconds, by this computer's clock. */
  add(PopupNum: number, minutes: number, now = Date.now()): void {
    this.#until.set(PopupNum, now + minutes * 60_000);
  }

  has(PopupNum: number, now = Date.now()): boolean {
    return (this.#until.get(PopupNum) ?? 0) > now;
  }
}

/** OK without more: whoever comes back to the patient soon isn't told again. */
export const afterOk = 10;
/** "Another time" can be up to a day. */
export const longestSilence = 24 * 60;

export const silenceFault = (minutes: number | null): string | null =>
  minutes !== null && Number.isInteger(minutes) && minutes >= 1 && minutes <= longestSilence
    ? null
    : `Enter minutes between 1 and ${longestSilence}.`;

/** What comes up for this patient, one after the other. */
export const comingUp = (items: readonly Row[], silences: Silences, now = Date.now()): readonly Row[] =>
  items
    .filter((one) => one.IsForPatient && !one.IsArchived && !one.IsOver && !silences.has(one.PopupNum ?? 0, now))
    .sort((one, other) => (one.PopupNum ?? 0) - (other.PopupNum ?? 0));

export const levelNames: Record<Level, string> = {
  Patient: "Patient",
  Family: "Family",
  SuperFamily: "Super Family",
  Automation: "Automation",
};

/** One that is for a super family keeps its level, also when the patient is in none any more. */
export const levelChoices = (hasSuperFamily: boolean, own?: Level): readonly Level[] =>
  hasSuperFamily || own === "SuperFamily" ? ["Patient", "Family", "SuperFamily"] : ["Patient", "Family"];

export interface Draft {
  text: string;
  level: Level;
  /** From when on it doesn't come up any more; null for never. */
  end: string | null;
}

type Kept = { [Field in "Description" | "PopupLevel" | "DateTimeDisabled"]?: Popup[Field] | undefined };
export const draftOf = ({ Description = "", PopupLevel = "Patient", DateTimeDisabled = null }: Kept): Draft => ({
  // Old ones have line ends of Windows and of others.
  text: Description.replace(/\r\n?/g, "\n"),
  level: PopupLevel,
  end: DateTimeDisabled,
});

export const faultOf = ({ text }: Draft, isEndUnread: boolean): string | null => {
  if (!text.trim()) return "Please enter text first.";
  return isEndUnread ? "Date Time Disabled is invalid." : null;
};

const isSameTime = (one: string | null, other: string | null) =>
  one === other || (one !== null && other !== null && Date.parse(one) === Date.parse(other));

/** Only what was changed: another text keeps the old one in the audit trail. */
export function changesOf(draft: Draft, popup: Kept): Operations["updatePopup"]["Body"] {
  const before = draftOf(popup);
  return {
    ...(draft.text !== before.text && { Description: draft.text }),
    ...(draft.level !== before.level && { PopupLevel: draft.level }),
    ...(!isSameTime(draft.end, before.end) && { DateTimeDisabled: draft.end }),
  };
}

export const newBody = (PatNum: number, { text, level, end }: Draft): Operations["createPopup"]["Body"] => ({
  PatNum,
  Description: text,
  PopupLevel: level,
  DateTimeDisabled: end,
});

/**
 * How long a new one comes up in this practice, in minutes, as the preference has it: "7", "1.12:00" or "02:30:00". Null for always.
 */
export function usualMinutes(preference: string): number | null {
  const [, whole, days, hours, minutes] =
    /^\s*(?:(\d+)|(?:(\d+)\.)?(\d+):(\d+)(?::\d+(?:\.\d+)?)?)\s*$/.exec(preference) ?? [];
  const sum = whole ? Number(whole) * 1440 : Number(days ?? 0) * 1440 + Number(hours ?? 0) * 60 + Number(minutes ?? 0);
  return sum > 0 ? sum : null;
}

/** Whoever wrote it may change it; others need the permission. */
export const isOwn = ({ UserNum }: Popup, me: number): boolean => UserNum === me;

/** The mark in the list: until when it comes up, or that it doesn't any more. */
export function stateOf({ IsArchived, IsOver, DateTimeDisabled }: Row, today: Day): "Deleted" | "Disabled" | string {
  if (IsArchived) return "Deleted";
  if (!DateTimeDisabled) return "";
  const day = DateTimeDisabled.slice(0, 10);
  return IsOver ? "Disabled" : day === today ? "Until today" : `Until ${shortDate(day)}`;
}

export interface Version {
  number: number;
  user: number | null;
  /** When this text was written. */
  time: string | null;
  level: Level;
  end: string | null;
  text: string;
}

/**
 * Each text that it had, the oldest first, and the present one last. When a text is replaced the old one is kept with the time of the
 * change, so each was written when the one before it was put away.
 */
export function versionsOf(popup: Popup, archived: readonly Popup[]): readonly Version[] {
  const time = ({ DateTimeEntry }: Popup) => Date.parse(DateTimeEntry ?? "") || 0;
  const all = [...archived].sort(
    (one, other) => time(one) - time(other) || (one.PopupNum ?? 0) - (other.PopupNum ?? 0),
  );
  return [...all, popup].map((one, index) => ({
    number: one.PopupNum ?? 0,
    user: one.UserNum || null,
    time: (index > 0 ? all[index - 1]?.DateTimeEntry : popup.DateTimeEntry) ?? null,
    level: one.PopupLevel ?? "Patient",
    end: one.DateTimeDisabled ?? null,
    text: one.Description ?? "",
  }));
}

/** When the present text was written, for the line under it; null when it is still the first. */
export const lastEdit = (archived: readonly Popup[]): string | null =>
  archived.length > 0 ? (versionsOf({}, archived).at(-1)?.time ?? null) : null;

/** Whose note it is: the family's stands under the name of whoever it was written for. */
export const titleOf = ({ FName, LName, PopupLevel }: Row): string => {
  const name = `${FName} ${LName}`.trim();
  if (PopupLevel === "Family") return `Popup for the family of ${name}`;
  return PopupLevel === "SuperFamily" ? `Popup for the super family of ${name}` : `Popup for ${name}`;
};
