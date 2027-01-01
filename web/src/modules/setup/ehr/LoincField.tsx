// SPDX-License-Identifier: AGPL-3.0-or-later
// A lab test by its LOINC code or a word of its name.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useSettled } from "../../../app/usePatientSearch";
import { TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";

export function LoincField({ onPick }: { onPick: (code: string) => void }) {
  const [typed, setTyped] = useState("");
  const Search = useSettled(typed).trim();
  const { data } = useApi(
    "listLoincs",
    { Query: { Search, Limit: 50 } },
    { isOn: Search.length >= 2, keepsLast: true, old: { types: ["codesystem.updated"] } },
  );
  const found = Search.length >= 2 ? (data?.data.Items ?? []) : [];
  return (
    <>
      <TextField label="Lab test" hint="A word of its name, or its LOINC code" value={typed} onChange={setTyped} />
      <PickField
        label={`Found: ${found.length}`}
        none={Search.length >= 2 ? "Choose one" : "Type two letters first"}
        value={null}
        choices={found.map((one) => ({ value: one.LoincCode ?? "", text: `${one.LoincCode} ${one.NameShort ?? ""}` }))}
        onChange={(code) => code && onPick(code)}
      />
    </>
  );
}
