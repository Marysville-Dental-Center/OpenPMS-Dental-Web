// SPDX-License-Identifier: AGPL-3.0-or-later
// CareCredit in the menu of an appointment: the offer to a patient who is pre-approved, or the application of one who isn't (ControlAppt.cs, its
// menu's CareCredit part). Only where the program link is turned on.
import { type CareCreditAsking, careCreditStatus, mayNotApply, offerOf, useCareCredit } from "../../../app/careCredit";
import { useLists } from "../../../app/lists";
import type { MenuEntry } from "../../../ui/Menu";

interface Offered {
  PatNum: number;
  ClinicNum: number | null;
  ProvNum: number | null;
  /** What the patient is expected to pay for the appointment. */
  portion: number;
  fields: readonly { FieldName?: string; FieldValue?: string }[];
}

/** Nothing while the lists are on their way: no menu waits for them. */
export function useOffer(): (one: Offered) => readonly MenuEntry[] {
  const { lists } = useLists("Programs", "ProgramProperties", "PatFieldDefs", "Clinics", "Prefs");
  const { start } = useCareCredit();
  const isOn = lists?.Programs.some((one) => one.ProgName === "CareCredit" && one.Enabled) ?? false;
  return ({ PatNum, ClinicNum, ProvNum, portion, fields }) => {
    const offer = isOn && lists && !mayNotApply(ClinicNum, lists) ? offerOf(careCreditStatus(fields, lists)) : null;
    if (!offer) return [];
    const asking: CareCreditAsking = {
      ...offer.asking(portion),
      PatNum,
      ClinicNum: ClinicNum ?? 0,
      ProvNum: ProvNum ?? 0,
    };
    // Straight from the click, or the browser opens no window.
    return [{ text: offer.text, onSelect: () => void start(asking, { title: offer.text }) }];
  };
}
