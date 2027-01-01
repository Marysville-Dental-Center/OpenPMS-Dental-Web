// SPDX-License-Identifier: AGPL-3.0-or-later
// Electronic payer IDs (FormElectIDs.cs, FormElectIDEdit.cs). Those of a clearinghouse come from there: only Medicaid and the comment are the
// practice's.
import { useState } from "react";
import { type ListRows, prefOf, useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { ChoiceField } from "../../../ui/Field";
import { Rows } from "../lists/Rows";
import { inOrder } from "../lists/rules";
import { changed, type Table, useTable } from "../table";
import styles from "./Insurance.module.css";
import { attributesOf, type PayerId } from "./rules";

const table: Table<"ElectIDNum"> = {
  lists: ["ElectIDs"],
  key: "ElectIDNum",
  get: "getElectID",
  create: "createElectID",
  update: "updateElectID",
};
type Bridge = PayerId["CommBridge"] | "All";

/** That of the usual clearinghouse for dental claims, else for medical ones. */
function usualBridge(lists: {
  Prefs: readonly ListRows["Prefs"][];
  Clearinghouses: readonly ListRows["Clearinghouses"][];
}): Bridge {
  for (const name of ["ClearinghouseDefaultDent", "ClearinghouseDefaultMed"]) {
    const key = Number(prefOf(lists.Prefs, name));
    const found = lists.Clearinghouses.find(({ ClearinghouseNum }) => ClearinghouseNum === key);
    if (found) return found.CommBridge;
  }
  return "All";
}

export function PayerIds() {
  const { lists, error, refetch } = useLists("ElectIDs", "Prefs", "Clearinghouses");
  const { missing } = useRights();
  const { save, isSaving } = useTable<"ElectIDNum", PayerId>(table);
  const [chosen, setChosen] = useState<Bridge | null>(null);
  const bridge = chosen ?? (lists ? usualBridge(lists) : "All");
  const bridges = [...new Set((lists?.ElectIDs ?? []).map(({ CommBridge }) => CommBridge))].sort();
  const offered = bridge === "All" || bridges.includes(bridge) ? bridges : [bridge, ...bridges];
  return (
    <Rows
      title="Payer IDs"
      where="Setup > Family / Insurance"
      one="payer ID"
      about="The lists of clearinghouses, and your own ones."
      rows={
        lists &&
        inOrder(
          lists.ElectIDs.filter(({ CommBridge }) => bridge === "All" || CommBridge === bridge),
          ({ CarrierName, PayorID }) => [CarrierName, PayorID],
        )
      }
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      rowKey={(row) => row.ElectIDNum}
      nameOf={(row) => row.CarrierName}
      wordsOf={(row) => [row.CarrierName, row.PayorID, row.Comments]}
      columns={[
        { id: "carrier", head: "Carrier", kind: "show", show: (row) => row.CarrierName },
        { id: "id", head: "Payer ID", kind: "show", show: (row) => row.PayorID },
        { id: "medicaid", head: "Is Medicaid", kind: "show", show: (row) => (row.IsMedicaid ? "Yes" : "") },
        { id: "bridge", head: "CommBridge", kind: "show", isExtra: true, show: (row) => row.CommBridge },
        { id: "comments", head: "Comments", kind: "show", isExtra: "wide", show: (row) => row.Comments },
      ]}
      sieve={
        <ChoiceField<Bridge>
          label="CommBridge"
          value={bridge}
          choices={[{ value: "All", text: "All" }, ...offered.map((value) => ({ value, text: value }))]}
          onChange={setChosen}
        />
      }
      form={{
        first: (row) => ({
          PayorID: row?.PayorID ?? "",
          CarrierName: row?.CarrierName ?? "",
          IsMedicaid: row?.IsMedicaid ?? false,
          Comments: row?.Comments ?? "",
        }),
        fields: (row) => () => {
          const isTheirs = row !== undefined && row.CommBridge !== "None";
          return [
            { kind: "text", name: "PayorID", label: "Payer ID", required: true, readOnly: isTheirs },
            { kind: "text", name: "CarrierName", label: "Carrier Name", required: true, readOnly: isTheirs },
            { kind: "switch", name: "IsMedicaid", label: "Is Medicaid" },
            { kind: "note", name: "Comments", label: "Comments", rows: 3 },
            {
              kind: "own",
              label: "attributes",
              isOff: !isTheirs,
              show: () =>
                row && (
                  <section aria-label="From the clearinghouse">
                    <h3>{`From ${row.CommBridge}`}</h3>
                    <dl className={styles.facts}>
                      {attributesOf(row).map(({ name, value }) => (
                        <div key={name}>
                          <dt>{name}</dt>
                          <dd>{value || "No"}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ),
            },
          ];
        },
        faultOf: ({ PayorID, CarrierName }) => {
          if (!PayorID) return "Payer ID cannot be blank.";
          return CarrierName ? null : "Carrier name cannot be blank.";
        },
        save: (row, draft) => save(row, row ? changed(draft, row) : draft),
        isSaving,
      }}
    />
  );
}
