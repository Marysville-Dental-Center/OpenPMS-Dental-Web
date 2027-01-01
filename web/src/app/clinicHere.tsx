// SPDX-License-Identifier: AGPL-3.0-or-later
// The clinic one works in (Clinics.ClinicNum of the Windows app): what lists and views begin with, and what a new record gets. 0 is the
// headquarters, where one sees all that belongs to no clinic. Only for practices with clinics; for the others it is always 0.
import { createContext, type ReactNode, use, useMemo, useRef, useState } from "react";
import { MenuButton, type MenuEntries } from "../ui/Menu";
import { clinicsOf } from "./clinics";
import { useApi } from "./data";
import { prefOf, useLists } from "./lists";
import { room, useRoom } from "./room";
import { useSave } from "./saving";
import { useSession } from "./session";

interface Here {
  /** `undefined` until it is known. */
  clinic: number | undefined;
  /** What one may choose. Empty: there is nothing to choose, and nothing about it shows. */
  choices: readonly { value: number; text: string }[];
  choose: (clinic: number) => void;
  /** It couldn't be read. */
  retry?: () => void;
}
const nowhere: Here = { clinic: 0, choices: [], choose: () => {} };
const ClinicHere = createContext<Here>(nowhere);
/** As the other thing that the browser keeps (density.ts) it says nothing about anybody. */
const key = "openpms-clinic";

/** What `getAuthMe` says of the person's clinics. */
type Own = { IsRestricted?: boolean; ClinicNums: readonly number[]; DefaultClinicNum?: number | null };

/**
 * Where one begins (Clinics.LoadClinicNumForUser). `shown` are the clinics that the person may choose, without hidden ones. `last` goes by what
 * the practice has chosen (`ClinicTrackLast`): of the person, also `undefined` when nothing is noted; of the computer, `null` when nobody knows it.
 */
export function startsIn(
  { IsRestricted = false, ClinicNums, DefaultClinicNum }: Own,
  shown: readonly number[],
  last: { of: "User"; clinic: number | undefined } | { of: "Workstation"; clinic: number | null } | { of: "None" },
): number {
  const own = DefaultClinicNum ?? 0;
  // Who is kept to some clinics never begins at the headquarters, unless there is no clinic at all.
  const hidden = ClinicNums.includes(own) ? own : (ClinicNums[0] ?? 0);
  const first = shown.includes(own) ? own : IsRestricted ? (shown[0] ?? hidden) : 0;
  if (last.of === "Workstation") {
    // One who may work everywhere begins where the computer is, also when that is no clinic.
    if (!IsRestricted) return last.clinic ?? own;
    return last.clinic !== null && shown.includes(last.clinic) ? last.clinic : first;
  }
  const noted = last.of === "User" ? (last.clinic ?? own) : own;
  return shown.includes(noted) ? noted : IsRestricted ? first : 0;
}

const waiting: Here = { clinic: undefined, choices: [], choose: () => {} };
const needed = ["Clinics", "Prefs", "UserOdPrefs"] as const;

export function ClinicProvider({ children }: { children: ReactNode }) {
  const me = useApi("getAuthMe", {});
  const own = me.data?.data.Clinics;
  const device = me.data?.data.Device;
  const isAnswered = me.data !== undefined;
  const isOn = own?.Enabled === true;
  const read = useLists<(typeof needed)[number]>(...(isOn ? needed : []));
  const lists = isOn ? read.lists : undefined;
  const { save } = useSave("setUserOdPrefs");
  const { UserNum } = useSession().session.User;
  // Another person begins anew.
  const [chosen, setChosen] = useState<{ UserNum: number; clinic: number } | null>(null);
  const failed = me.error ? me.refetch : read.error ? read.refetch : undefined;
  const again = useRef(failed);
  again.current = failed;
  const isFailed = failed !== undefined;
  const here = useMemo((): Here => {
    if (isAnswered && !isOn) return nowhere;
    // Payments are booked to the clinic one works in, so without an answer it isn't guessed.
    if (!own || !lists) return isFailed ? { ...waiting, retry: () => void again.current?.() } : waiting;
    const kept = prefOf(lists.Prefs, "ClinicTrackLast");
    const stored = lists.UserOdPrefs.find((one) => one.FkeyType === "ClinicLast" && one.UserNum === UserNum)?.Fkey;
    const shown = clinicsOf(lists, own).shown.map((one) => ({
      value: one.ClinicNum,
      text: one.Abbr || one.Description,
    }));
    const clinic =
      chosen?.UserNum === UserNum
        ? chosen.clinic
        : startsIn(
            own,
            shown.map(({ value }) => value),
            kept === "User"
              ? { of: "User", clinic: stored }
              : kept === "Workstation"
                ? // What was chosen here last; else the clinic that the computer stands in.
                  { of: "Workstation", clinic: numberIn(localStorage.getItem(key)) ?? clinicOf(device) }
                : { of: "None" },
          );
    // Nothing that is typed is lost by it, so nobody is asked.
    const choose = (next: number) => {
      if (next === clinic) return;
      setChosen({ UserNum, clinic: next });
      if (kept === "Workstation") localStorage.setItem(key, String(next));
      // When it can't be noted, one begins where one did before.
      if (kept === "User")
        void save({
          Body: {
            Items: [
              ...(stored === undefined ? [] : [{ FkeyType: "ClinicLast" as const, Fkey: stored, ValueString: null }]),
              { FkeyType: "ClinicLast", Fkey: next, ValueString: "" },
            ],
          },
        });
    };
    return {
      clinic,
      choices: own.IsRestricted ? shown : [{ value: 0, text: "Headquarters" }, ...shown],
      choose,
    };
  }, [isAnswered, isOn, own, device, lists, isFailed, chosen, save, UserNum]);
  return <ClinicHere value={here}>{children}</ClinicHere>;
}
const numberIn = (text: string | null): number | null => (text && /^\d+$/.test(text) ? Number(text) : null);

/** `null` without a device: then nobody knows where the computer stands. */
const clinicOf = (device: { ClinicNum?: number | null } | null | undefined): number | null =>
  device ? (device.ClinicNum ?? 0) : null;

/** The clinic one works in; 0 without clinics, and `undefined` until it is known. */
export const useClinicHere = (): number | undefined => use(ClinicHere).clinic;

/** In a menu: where one is, and the way to another. Nothing where there is nothing to choose. */
function useClinicEntries(): { name: string; entries: MenuEntries } {
  const { clinic, choices, choose, retry } = use(ClinicHere);
  if (retry) return { name: "Clinic not known", entries: [{ text: "Retry", onSelect: retry }] };
  if (choices.length < 2 || clinic === undefined) return { name: "", entries: [] };
  return {
    name: choices.find((one) => one.value === clinic)?.text ?? "Headquarters",
    entries: choices.map(({ value, text }) => ({
      text,
      isChecked: value === clinic,
      onSelect: () => choose(value),
    })),
  };
}

/** So many letters of a long name stand in the header, and so many with less room; the button's label and the menu have all of it. */
const most = { whole: 18, less: 12 };

/** In the header. Without room for it, it stands in the person's menu. */
export function ClinicMenu() {
  const { name, entries } = useClinicEntries();
  const space = useRoom();
  if (space === room.least || !name) return null;
  const letters = space === room.whole ? most.whole : most.less;
  return (
    <MenuButton kind="onHeader" label={`Clinic: ${name}`} entries={entries}>
      {name.length > letters ? `${name.slice(0, letters - 1).trimEnd()}…` : name}
    </MenuButton>
  );
}

/** For the person's menu, without room for it in the header. */
export function useClinicInMenu(): { name: string; entry: MenuEntries[number] | undefined } {
  const { name, entries } = useClinicEntries();
  const isHere = useRoom() === room.least && name !== "";
  return isHere ? { name, entry: { text: "Clinic", note: name, entries } } : { name: "", entry: undefined };
}
