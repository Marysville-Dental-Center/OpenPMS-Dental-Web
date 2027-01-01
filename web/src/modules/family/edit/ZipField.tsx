// SPDX-License-Identifier: AGPL-3.0-or-later
// The ZIP code: typed, or one of those that are used often. It brings the town along, and one that the list doesn't have can be added to it.
import { useState } from "react";
import type { ListRows } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useChoose } from "../../../ui/Dialog";
import { CheckField, TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import type { Draft } from "./draft";
import { troubleText } from "./form";
import { leaveZip, townOf, zipChoices } from "./typing";
import { noTown, ZipTowns } from "./ZipTowns";

type ZipCode = ListRows["ZipCodes"];
type Town = Pick<Draft, "Zip" | "City" | "State">;

const nameOf = ({ ZipCodeDigits, City, State }: ZipCode) =>
  [ZipCodeDigits, [City, State].filter(Boolean).join(", ")].filter(Boolean).join(" ");
export const noZip = "Please enter a zipcode first.";

/** What happens around the field. The line for a new code stands below the address, so the form places it. */
export function useZip(now: Town, all: readonly ZipCode[], onChange: (town: Partial<Town>) => void) {
  const choose = useChoose();
  const [isAdding, setAdding] = useState(false);
  /** The towns of this code stand below, to be changed. */
  const [edited, setEdited] = useState("");
  const pick = async (rows: readonly ZipCode[]) => {
    const choices = rows.map((one) => ({ value: String(one.ZipCodeNum), label: nameOf(one) }));
    const chosen = await choose({ title: "Choose a zip code", text: "Several towns have this zip code.", choices });
    const row = rows.find((one) => String(one.ZipCodeNum) === chosen);
    if (row) onChange(townOf(row));
  };
  const leave = () => {
    const left = leaveZip(now, all);
    if (left.kind === "fill") onChange(townOf(left.row));
    if (left.kind === "choose") void pick(left.rows);
    if (left.kind === "new") setAdding(true);
  };
  const edit = () => {
    const isKnown = all.some((one) => one.ZipCodeDigits === now.Zip);
    setAdding(!isKnown);
    setEdited(isKnown ? now.Zip : "");
  };
  return { leave, isAdding, setAdding, edited, setEdited, edit };
}
type Zip = ReturnType<typeof useZip>;

export function ZipField({
  label,
  now,
  all,
  onChange,
  zip: { leave, edit },
  onFault,
  ...ties
}: {
  label: string;
  now: Town;
  all: readonly ZipCode[];
  onChange: (town: Partial<Town>) => void;
  zip: Zip;
  onFault: (text: string) => void;
  required?: boolean | undefined;
  fault?: string | undefined;
}) {
  const often = zipChoices(now.Zip, all);
  return (
    <TextField
      label={label}
      value={now.Zip}
      onChange={(Zip) => onChange({ Zip })}
      onBlur={leave}
      {...ties}
      after={
        <MenuButton
          kind="subtle"
          icon="down"
          iconAfter={undefined}
          iconOnly
          entries={[
            ...often.map((one) => ({ text: nameOf(one), onSelect: () => onChange(townOf(one)) })),
            ...(often.length > 0 ? (["line"] as const) : []),
            {
              text: "Edit Zip",
              icon: "edit",
              onSelect: () => (now.Zip.trim() ? edit() : onFault(noZip)),
            },
          ]}
        >
          {`Choose ${label}`}
        </MenuButton>
      }
    />
  );
}

/** Below the address: one that nobody knows yet, or the towns of one that the list has. */
export function NewZip({
  now,
  zip,
  all,
  region,
  onChange,
}: {
  now: Town;
  zip: Zip;
  all: readonly ZipCode[];
  region: string;
  onChange: (town: Partial<Town>) => void;
}) {
  if (!zip.edited) return <Adding now={now} zip={zip} />;
  const close = () => zip.setEdited("");
  return (
    <ZipTowns
      key={zip.edited}
      zip={zip.edited}
      all={all}
      region={region}
      onUse={(row) => {
        onChange(townOf(row));
        close();
      }}
      onClose={close}
    />
  );
}

/** With the city and state that stand in the form. */
function Adding({ now: { Zip, City, State }, zip: { isAdding, setAdding } }: { now: Town; zip: Zip }) {
  const { save, isSaving } = useSave("createZipCode", { record: "the ZIP code" });
  const [IsFrequent, setFrequent] = useState(false);
  const [fault, setFault] = useState("");
  if (!isAdding || !Zip.trim()) return null;
  const close = () => {
    setAdding(false);
    setFrequent(false);
    setFault("");
  };
  const add = async () => {
    if (!City.trim() || !State.trim()) {
      setFault(noTown);
      return;
    }
    const added = await save({ Body: { ZipCodeDigits: Zip, City, State, IsFrequent } });
    if (added.ok) close();
    else setFault(troubleText(added.error));
  };
  return (
    <Bar
      kind={fault ? "danger" : "info"}
      onClose={close}
      actions={
        <>
          <CheckField label="Used Frequently" checked={IsFrequent} onChange={setFrequent} />
          <Button busy={isSaving} onPress={() => void add()}>
            Add to the list
          </Button>
        </>
      }
    >
      {fault || `${Zip} is not in the list of zip codes. Type its city and state to add it.`}
    </Bar>
  );
}
