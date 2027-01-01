// SPDX-License-Identifier: AGPL-3.0-or-later
// Contacts (FormContacts.cs, FormContactEdit.cs): who the practice calls that is no patient, by category.

import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useCallEntry } from "../../../app/call";
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import { ChoiceField } from "../../../ui/Field";
import { changed, type Table, useTable } from "../table";
import styles from "./Lists.module.css";
import { Rows } from "./Rows";
import { inOrder } from "./rules";

type Contact = Required<Schemas["Contact"]>;
const table: Table<"ContactNum"> = {
  lists: [],
  key: "ContactNum",
  get: "getContact",
  create: "createContact",
  update: "updateContact",
  remove: "deleteContact",
};

export function Contacts() {
  const { lists, error, refetch } = useLists("Defs");
  const answer = useApi("listContacts", { Query: { Limit: 1000 } }, { old: { types: ["contact.*"] } });
  const { save, remove, isSaving } = useTable<"ContactNum", Contact>(table);
  const [category, setCategory] = useState(0);
  const all = defsOf(lists?.Defs ?? [], "ContactCategories", { withHidden: true });
  const contacts = (answer.data?.data.Items ?? []) as readonly Contact[];
  const call = useCallEntry();
  const nameOfCategory = (key: number | null) => all.find(({ DefNum }) => DefNum === key)?.ItemName ?? "No category";
  const placeOf = (key: number | null) => {
    const at = all.findIndex(({ DefNum }) => DefNum === key);
    return String(at < 0 ? all.length : at);
  };
  const again = (fault: string | null) => {
    void answer.refetch();
    return fault;
  };
  const rows = inOrder(
    contacts.filter((row) => !category || row.Category === category),
    (row) => [placeOf(row.Category), row.LName, row.FName],
  );
  return (
    <Rows
      title="Contacts"
      one="contact"
      rows={lists && answer.data ? rows : undefined}
      error={error ?? answer.error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      rowKey={(row) => row.ContactNum}
      nameOf={(row) => `${row.FName} ${row.LName}`.trim()}
      menuOf={(row) => [call(row.WkPhone, `${row.FName} ${row.LName}`.trim())]}
      wordsOf={(row) => [row.LName, row.FName, row.WkPhone, row.Fax, row.Notes]}
      headOf={(row) => nameOfCategory(row.Category)}
      columns={[
        { id: "last", head: "Last Name", width: "24%", kind: "show", show: (row) => row.LName },
        { id: "first", head: "First Name", kind: "show", show: (row) => row.FName },
        {
          id: "phone",
          head: "Wk Phone",
          kind: "show",
          show: (row) => <span className={styles.phone}>{row.WkPhone}</span>,
        },
        {
          id: "fax",
          head: "Fax",
          kind: "show",
          isExtra: true,
          show: (row) => <span className={styles.phone}>{row.Fax}</span>,
        },
        { id: "note", head: "Note", width: "32%", kind: "show", isExtra: true, show: (row) => row.Notes },
      ]}
      sieve={
        <ChoiceField
          label="Category"
          value={category}
          choices={[
            { value: 0, text: "All" },
            ...all.filter((one) => !one.IsHidden).map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
          ]}
          onChange={setCategory}
        />
      }
      form={{
        first: (row) => ({
          LName: row?.LName ?? "",
          FName: row?.FName ?? "",
          WkPhone: row?.WkPhone ?? "",
          Fax: row?.Fax ?? "",
          Category: row ? row.Category : category || (all.find((one) => !one.IsHidden)?.DefNum ?? null),
          Notes: row?.Notes ?? "",
        }),
        fields: (row) => () => [
          { kind: "text", name: "LName", label: "Last Name", required: true, capitals: 1 },
          { kind: "text", name: "FName", label: "First Name", hint: "Optional", capitals: 1 },
          { kind: "text", name: "WkPhone", label: "Wk Phone" },
          { kind: "text", name: "Fax", label: "Fax" },
          {
            kind: "choice",
            name: "Category",
            label: "Category",
            choices: all
              .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === row?.Category)
              .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
          },
          { kind: "note", name: "Notes", label: "Notes" },
        ],
        faultOf: ({ LName, Category }) => {
          if (LName === "") return "Last Name cannot be blank.";
          return Category ? null : "Choose a category. They are in Setup > Definitions > Contact Categories.";
        },
        save: async (row, draft) => again(await save(row, row ? changed(draft, row) : draft)),
        isSaving,
      }}
      remove={async (row) => again(await remove(row))}
    >
      {answer.data?.data.Next && <p>There are more than 1000. Only the first ones are here.</p>}
    </Rows>
  );
}
