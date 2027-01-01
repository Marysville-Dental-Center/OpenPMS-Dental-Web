// SPDX-License-Identifier: AGPL-3.0-or-later
// For which clinics a link has no button (FormProgramLinkHideClinics.cs). Saved by itself.
import { useState } from "react";
import type { Clinics } from "../../../app/clinics";
import { useSave } from "../../../app/saving";
import { PickManyField } from "../../../ui/PickField";
import { faultText, useListsAgain } from "../asking";
import type { Whole } from "./link";

export function HiddenClinics({ whole, clinics, readOnly }: { whole: Whole; clinics: Clinics; readOnly: boolean }) {
  const [hidden, setHidden] = useState<ReadonlySet<number>>(
    () =>
      new Set(
        (whole.Properties ?? [])
          .filter(
            ({ PropertyDesc, ClinicNum }) => PropertyDesc === "ClinicHideButton" && clinics.may(ClinicNum || null),
          )
          .map(({ ClinicNum }) => ClinicNum),
      ),
  );
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("setProgramLinkHiddenClinics");
  const again = useListsAgain();
  const put = async (next: ReadonlySet<number>) => {
    const before = hidden;
    setHidden(next);
    const saved = await save({ Path: { ProgramNum: whole.ProgramNum ?? 0 }, Body: { ClinicNums: [...next] } });
    again("ProgramProperties");
    setFault(saved.ok ? null : faultText(saved.error));
    if (!saved.ok) setHidden(before);
  };
  return (
    <PickManyField
      label="Hide Button for Clinics"
      hint="Counts at once"
      things="clinics"
      none="None: all clinics have it"
      fault={fault ?? undefined}
      readOnly={readOnly || isSaving}
      values={hidden}
      choices={[
        ...(clinics.isRestricted ? [] : [{ value: 0, text: "HQ" }]),
        ...clinics.shown.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
      ]}
      onChange={(next) => void put(next)}
    />
  );
}
