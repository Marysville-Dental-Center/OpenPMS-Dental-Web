// SPDX-License-Identifier: AGPL-3.0-or-later
// For which clinics a link has no button (FormProgramLinkHideClinics.cs). Saved by itself.
import { useState } from "react";
import type { Clinics } from "../../../app/clinics";
import { useLists } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { PickManyField } from "../../../ui/PickField";
import { faultText, useListsAgain } from "../asking";
import type { Whole } from "./link";

export function HiddenClinics({ whole, clinics, readOnly }: { whole: Whole; clinics: Clinics; readOnly: boolean }) {
  // As it is now: a colleague may hide it for another clinic meanwhile.
  const properties = useLists("ProgramProperties").lists?.ProgramProperties.filter(
    ({ ProgramNum }) => ProgramNum === whole.ProgramNum,
  );
  const hidden: ReadonlySet<number> = new Set(
    (properties ?? whole.Properties ?? [])
      .filter(({ PropertyDesc, ClinicNum }) => PropertyDesc === "ClinicHideButton" && clinics.may(ClinicNum || null))
      .map(({ ClinicNum }) => ClinicNum ?? 0),
  );
  /** What was sent last, until it stands in the list. */
  const [sent, setSent] = useState<ReadonlySet<number> | null>(null);
  const text = [...hidden].toSorted((one, other) => one - other).join();
  const [known, setKnown] = useState(text);
  if (known !== text) {
    setKnown(text);
    setSent(null);
  }
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("setProgramLinkHiddenClinics");
  const again = useListsAgain();
  const put = async (next: ReadonlySet<number>) => {
    setSent(next);
    const saved = await save({ Path: { ProgramNum: whole.ProgramNum ?? 0 }, Body: { ClinicNums: [...next] } });
    again("ProgramProperties");
    setFault(saved.ok ? null : faultText(saved.error));
    if (!saved.ok) setSent(null);
  };
  return (
    <PickManyField
      label="Hide Button for Clinics"
      hint="Counts at once"
      things="clinics"
      none="None: all clinics have it"
      fault={fault ?? undefined}
      readOnly={readOnly || isSaving}
      values={sent ?? hidden}
      choices={[
        ...(clinics.isRestricted ? [] : [{ value: 0, text: "HQ" }]),
        ...clinics.shown.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
      ]}
      onChange={(next) => void put(next)}
    />
  );
}
