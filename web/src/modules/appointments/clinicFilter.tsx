// SPDX-License-Identifier: AGPL-3.0-or-later
// The clinic in the filters of the lists (ComboBoxClinicPicker.cs): they begin with the one that one works in, and at the headquarters with what
// has no clinic. Where the practice wants it ("Enterprise Appointment Lists"), only one clinic after the other can be seen.
import { useClinicHere } from "../../app/clinicHere";
import type { Clinics } from "../../app/clinics";
import { isPrefOn, type Lists } from "../../app/lists";
import { PickField } from "../../ui/PickField";

type Prefs = Lists<"Prefs">["Prefs"];
/** `null` is all of them, and the only answer for a practice without clinics. */
export type Chosen = number | null;

const all = "all";
const isOneByOne = (prefs: Prefs): boolean => isPrefOn(prefs, "EnterpriseApptList");

/** `undefined` until the clinic one works in is known: then nothing is asked for. */
export function useUsualClinic(prefs: Prefs | undefined): Chosen | undefined {
  const here = useClinicHere();
  if (!prefs) return undefined;
  return isPrefOn(prefs, "EasyNoClinics") ? null : here;
}

export function clinicIn(text: string | undefined, prefs: Prefs, usual: Chosen): Chosen {
  if (/^\d+$/.test(text ?? "")) return Number(text);
  return text === all && !isOneByOne(prefs) ? null : usual;
}
/** Only what isn't as usual stands in the address. */
export const clinicText = (clinic: Chosen, usual: Chosen): string | undefined =>
  clinic === usual ? undefined : clinic === null ? all : String(clinic);

export function ClinicFilter({
  clinics,
  prefs,
  value,
  onChange,
}: {
  clinics: Clinics | undefined;
  prefs: Prefs;
  value: Chosen;
  onChange: (value: Chosen) => void;
}) {
  if (!clinics?.isOn) return null;
  const isOne = isOneByOne(prefs);
  return (
    <PickField
      label="Clinic"
      none="All"
      canBeNone={!isOne}
      value={value}
      choices={[
        // What has no clinic is for everybody; with "All" it comes along.
        ...(clinics.may(0) || isOne ? [{ value: 0, text: "Unassigned" }] : []),
        ...clinics.rows(value).map((one) => ({
          value: one.ClinicNum,
          text: one.Description,
          short: one.Abbr,
          isHidden: one.IsHidden,
        })),
      ]}
      onChange={onChange}
    />
  );
}
