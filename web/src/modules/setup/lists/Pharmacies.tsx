// SPDX-License-Identifier: AGPL-3.0-or-later
// Pharmacies (FormPharmacies.cs, FormPharmacyEdit.cs), and which clinics use them.

import { useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useCallEntry } from "../../../app/call";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { type ListRows, prefOf, useLists } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { ChoiceField } from "../../../ui/Field";
import { PickManyField } from "../../../ui/PickField";
import { faultText, useListsAgain, versionFor, versionShown } from "../asking";
import type { FieldOf } from "../RecordPanel";
import { changed } from "../table";
import styles from "./Lists.module.css";
import { Rows } from "./Rows";
import { clinicsTo, inOrder, isPhone } from "./rules";

type Pharmacy = ListRows["Pharmacies"];
interface Draft {
  StoreName: string;
  Phone: string;
  Fax: string;
  Address: string;
  Address2: string;
  City: string;
  State: string;
  Zip: string;
  Note: string;
  clinics: readonly number[];
}
const texts = ["StoreName", "Phone", "Fax", "Address", "Address2", "City", "State", "Zip", "Note"] as const;

export function Pharmacies() {
  const { lists, error, refetch } = useLists("Pharmacies", "Clinics", "Prefs");
  const me = useApi("getAuthMe", {}).data?.data;
  const hasClinics = prefOf(lists?.Prefs ?? [], "EasyNoClinics") === "0";
  const links = useApi(
    "listPharmClinics",
    { Query: { Limit: 1000 } },
    { isOn: hasClinics, old: { types: ["pharmclinic.*", "pharmacy.*"] } },
  );
  const store = useSave("savePharmacy");
  const erase = useSave("deletePharmacy");
  const again = useListsAgain();
  const [clinic, setClinic] = useState(0);
  const own = useClinics(lists);
  const mayChoose = (key: number) => own?.may(key) ?? false;
  const clinics = own?.shown ?? [];
  const linksOf = (row: Pharmacy | undefined): readonly number[] =>
    (links.data?.data.Items ?? [])
      .filter((one) => row && one.PharmacyNum === row.PharmacyNum)
      .map(({ ClinicNum }) => ClinicNum ?? 0);
  const abbrs = (row: Pharmacy) =>
    // every clinic: the names of those that it has.
    (lists?.Clinics ?? [])
      .filter(({ ClinicNum }) => linksOf(row).includes(ClinicNum))
      .map(({ Abbr }) => Abbr)
      .join(", ");
  const read = (row: Pharmacy) => ask("getPharmacyWhole", { Path: { PharmacyNum: row.PharmacyNum } });
  const end = (saved: { ok: true } | { ok: false; error: unknown }) => {
    again("Pharmacies");
    if (hasClinics) void links.refetch();
    return saved.ok ? null : faultText(saved.error);
  };
  const save = async (row: Pharmacy | undefined, { clinics: chosen, ...draft }: Draft): Promise<string | null> => {
    const picked = new Set(chosen);
    if (!row) return end(await store.save({ Body: { ...draft, Clinics: clinicsTo([], picked, mayChoose) } }));
    const change = changed(draft, row);
    let now: readonly Schemas["PharmClinic"][] = [];
    const { etag, fault } = await versionFor<Partial<Pharmacy>>(
      async () => {
        const whole = await read(row);
        now = whole.data.Clinics ?? [];
        return whole as { data: Partial<Pharmacy>; etag: string | null };
      },
      row,
      change,
    );
    if (fault) return fault;
    // Only those that somebody has put in or out here: another one may be new meanwhile.
    const shown = new Set(linksOf(row));
    const touched = (key: number) => shown.has(key) !== picked.has(key);
    const Clinics = clinicsTo(
      now,
      new Set([...picked].filter(touched)),
      (key) => hasClinics && mayChoose(key) && touched(key),
    );
    return end(await store.save({ Body: { PharmacyNum: row.PharmacyNum, ...change, Clinics } }, { etag }));
  };
  const call = useCallEntry();
  const remove = async (row: Pharmacy): Promise<string | null> => {
    const { etag, fault } = await versionShown<object>(() => read(row), row);
    return fault ?? end(await erase.save({ Path: { PharmacyNum: row.PharmacyNum } }, { etag }));
  };
  const rows =
    lists && me && (!hasClinics || links.data)
      ? inOrder(
          lists.Pharmacies.filter((row) => !clinic || linksOf(row).includes(clinic)),
          ({ StoreName }) => [StoreName],
        )
      : undefined;
  return (
    <Rows<Pharmacy, Draft>
      title="Pharmacies"
      one="pharmacy"
      rows={rows}
      error={error ?? links.error}
      onRetry={() => {
        refetch();
        void links.refetch();
      }}
      rowKey={(row) => row.PharmacyNum}
      nameOf={(row) => row.StoreName}
      menuOf={(row) => [call(row.Phone, row.StoreName)]}
      wordsOf={(row) => [row.StoreName, row.Phone, row.Fax, row.Address, row.City, row.Note]}
      columns={[
        { id: "name", head: "Store Name", kind: "show", show: (row) => row.StoreName },
        { id: "phone", head: "Phone", kind: "show", show: (row) => <span className={styles.phone}>{row.Phone}</span> },
        {
          id: "fax",
          head: "Fax",
          kind: "show",
          isExtra: true,
          show: (row) => <span className={styles.phone}>{row.Fax}</span>,
        },
        {
          id: "address",
          head: "Address",
          kind: "show",
          isExtra: true,
          show: (row) => [row.Address, row.Address2].filter(Boolean).join(", "),
        },
        { id: "city", head: "City", kind: "show", show: (row) => row.City },
        ...(hasClinics ? ([{ id: "clinics", head: "Clinics", kind: "show", show: abbrs }] as const) : []),
        { id: "note", head: "Note", kind: "show", isExtra: true, show: (row) => row.Note },
      ]}
      sieve={
        hasClinics && (
          <ChoiceField
            label="Clinic"
            value={clinic}
            choices={[
              { value: 0, text: "All" },
              ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
            ]}
            onChange={setClinic}
          />
        )
      }
      form={{
        first: (row) => ({
          ...(Object.fromEntries(texts.map((name) => [name, row?.[name] ?? ""])) as Omit<Draft, "clinics">),
          clinics: linksOf(row).filter((key) => clinics.some(({ ClinicNum }) => ClinicNum === key)),
        }),
        fields: () => () => [
          { kind: "text", name: "StoreName", label: "Store Name", required: true },
          { kind: "text", name: "Phone", label: "Phone", hint: "(###)###-####" },
          { kind: "text", name: "Fax", label: "Fax", hint: "(###)###-####" },
          { kind: "text", name: "Address", label: "Address" },
          { kind: "text", name: "Address2", label: "Address 2" },
          { kind: "text", name: "City", label: "City" },
          { kind: "text", name: "State", label: "ST", letters: 5 },
          { kind: "text", name: "Zip", label: "Zip", letters: 11 },
          { kind: "note", name: "Note", label: "Note" },
          ...(hasClinics
            ? [
                {
                  kind: "own",
                  label: "clinics",
                  show: (draft, set) => (
                    <PickManyField
                      label="Clinics"
                      things="clinics"
                      none="None"
                      values={new Set(draft.clinics)}
                      choices={clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr }))}
                      onChange={(values) => set({ clinics: [...values] })}
                    />
                  ),
                } satisfies FieldOf<Draft>,
              ]
            : []),
        ],
        faultOf: ({ StoreName, Phone, Fax }) => {
          if (!StoreName) return "Store name cannot be blank.";
          if (Phone && !isPhone(Phone)) return "Phone number must be in a 10-digit format.";
          return Fax && !isPhone(Fax) ? "Fax number must be in a 10-digit format." : null;
        },
        save,
        isSaving: store.isSaving,
      }}
      remove={remove}
    />
  );
}
