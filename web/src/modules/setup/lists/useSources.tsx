// SPDX-License-Identifier: AGPL-3.0-or-later
// The referral sources as FrmReferralSelect shows them: what one sees of them, and adding, changing and deleting one. The page of the list has it, and
// the panel in which another module chooses a source.
import { type ReactNode, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { defsOf, prefOf, useLists } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { faultText, useListsAgain, versionShown } from "../asking";
import type { Practice } from "./ReferralPanel";
import { type ClinicSieve, isOfClinic, type Referral, type Sieve, showsReferral } from "./referral";
import { inOrder } from "./rules";

const start: Sieve = { Patient: true, Doctor: true, Other: true, "Preferred Only": false, Hidden: false };

export interface Sources {
  /** Those that show, in their order. Nothing until all is read. */
  rows: readonly Referral[] | undefined;
  error: unknown;
  refetch: () => void;
  specialtyOf: (row: Referral) => string;
  sieve: ReactNode;
  /** What the panel of one needs from here. Nothing until the lists are read. */
  shared:
    | { lists: Practice; clinics: readonly { ClinicNum: number; Abbr: string }[] | null; onSaved: () => void }
    | undefined;
  /** All of them, whatever shows. */
  referrals: readonly Referral[];
  remove: (row: Referral) => Promise<string | null>;
}

export function useSources(): Sources {
  const { lists, error, refetch } = useLists("Referrals", "Defs", "Prefs", "Clinics", "SheetDefs", "Userods");
  const me = useApi("getAuthMe", {}).data?.data;
  const hasClinics = prefOf(lists?.Prefs ?? [], "EasyNoClinics") === "0";
  const links = useApi(
    "listReferralClinicLinks",
    { Query: { Limit: 1000 } },
    { isOn: hasClinics, old: { types: ["referral.*"] } },
  );
  const erase = useSave("deleteReferral");
  const again = useListsAgain();
  const [changed, setChanged] = useState<Partial<Sieve>>({});
  const [chosen, setClinic] = useState<ClinicSieve | null>(null);
  const clinics = useClinics(lists)?.shown ?? [];
  // It begins with the clinic one works in.
  const own = me?.Device?.ClinicNum || me?.Clinics.DefaultClinicNum || 0;
  const clinic = chosen ?? (clinics.some(({ ClinicNum }) => ClinicNum === own) ? own : "all");
  const shows = {
    ...start,
    "Preferred Only": prefOf(lists?.Prefs ?? [], "ShowPreferedReferrals") === "1",
    ...changed,
  };
  const may = me?.Clinics.IsRestricted ? me.Clinics.ClinicNums : null;
  const specialties = defsOf(lists?.Defs ?? [], "ProviderSpecialties", { withHidden: true });
  const isReady = lists && me && (!hasClinics || links.data);
  const rows = isReady
    ? inOrder(
        lists.Referrals.filter(
          (row) =>
            showsReferral(row, shows) &&
            (!hasClinics || isOfClinic(row.ReferralNum, links.data?.data.Items ?? [], clinic, may)),
        ),
        (row) => [row.LName, row.FName],
      )
    : undefined;
  const saved = () => {
    again("Referrals");
    if (hasClinics) void links.refetch();
  };
  const remove = async (row: Referral): Promise<string | null> => {
    const Path = { ReferralNum: row.ReferralNum };
    const { etag, fault } = await versionShown<object>(() => askApi("getReferral", { Path }), row);
    if (fault) return fault;
    const gone = await erase.save({ Path }, { etag });
    again("Referrals");
    return gone.ok ? null : faultText(gone.error);
  };
  return {
    rows,
    error: error ?? links.error,
    refetch: () => {
      refetch();
      void links.refetch();
    },
    specialtyOf: (row) => (row.IsDoctor && specialties.find(({ DefNum }) => DefNum === row.Specialty)?.ItemName) || "",
    sieve: (
      <>
        {hasClinics && (
          <ChoiceField
            label="Clinic"
            value={clinic}
            choices={[
              { value: "all", text: "All" },
              { value: "none", text: "Unassigned" },
              ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
            ]}
            onChange={(value) => setClinic(value as ClinicSieve)}
          />
        )}
        {(Object.keys(start) as (keyof Sieve)[]).map((name) => (
          <CheckField
            key={name}
            label={name}
            checked={shows[name]}
            onChange={(isOn) => setChanged({ ...changed, [name]: isOn })}
          />
        ))}
      </>
    ),
    shared: lists && { lists, clinics: hasClinics ? clinics : null, onSaved: saved },
    referrals: lists?.Referrals ?? [],
    remove,
  };
}
