// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Zip: the towns that the practice's list has for one ZIP code. They are changed and deleted at once, without the patient's Save.
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import type { ListRows } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, TextField } from "../../../ui/Field";
import styles from "./Edit.module.css";
import { troubleText } from "./form";
import { useListAgain } from "./list-again";
import { typed } from "./typing";

type ZipCode = ListRows["ZipCodes"];
type Typed = Pick<ZipCode, "ZipCodeDigits" | "City" | "State" | "IsFrequent">;
/** One that is there, as it was read when its form opened, or a new one. */
type Edited = { from: Typed; row?: { ZipCodeNum: number; etag: string | null } };

export const noTown = "City,State, or Zip Cannot be left blank";
/** As the list has it, or empty. */
const typedOf = (row: Partial<ZipCode>): Typed => ({
  ZipCodeDigits: row.ZipCodeDigits ?? "",
  City: row.City ?? "",
  State: row.State ?? "",
  IsFrequent: row.IsFrequent ?? false,
});
const nameOf = ({ ZipCodeDigits, City, State }: Typed) =>
  [ZipCodeDigits, [City, State].filter(Boolean).join(", ")].filter(Boolean).join(" ");

export function ZipTowns({
  zip,
  all,
  region,
  onUse,
  onClose,
}: {
  zip: string;
  all: readonly ZipCode[];
  region: string;
  onUse: (row: ZipCode) => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const again = useListAgain("ZipCodes");
  const erase = useSave("deleteZipCode", { record: "the zip code" });
  const [edited, setEdited] = useState<Edited | null>(null);
  const [fault, setFault] = useState("");
  const [isReading, setReading] = useState(false);
  const rows = all.filter((one) => one.ZipCodeDigits === zip);
  /** As it is stored now, with its version: the question and the form are about that one. */
  const read = async (ZipCodeNum: number) => {
    setFault("");
    setReading(true);
    try {
      return await askApi("getZipCode", { Path: { ZipCodeNum } });
    } catch (error) {
      setFault(troubleText(error));
      await again();
      return null;
    } finally {
      setReading(false);
    }
  };
  const edit = async ({ ZipCodeNum }: ZipCode) => {
    const now = await read(ZipCodeNum);
    if (now) setEdited({ from: typedOf(now.data), row: { ZipCodeNum, etag: now.etag } });
  };
  const remove = async ({ ZipCodeNum }: ZipCode) => {
    const now = await read(ZipCodeNum);
    if (!now) return;
    const text = `${nameOf(typedOf(now.data))} goes from the list of zip codes. The addresses of patients stay as they are.`;
    if (!(await ask({ title: "Delete this zip code?", text, yes: "Delete", isDanger: true }))) return;
    const gone = await erase.save({ Path: { ZipCodeNum } }, { etag: now.etag });
    if (!gone.ok) setFault(troubleText(gone.error));
    await again();
  };
  return (
    <section className={styles.towns} aria-label={`Zip code ${zip} in the list`}>
      <div className={styles.actions}>
        <strong>{`Zip code ${zip} in the list`}</strong>
        <Button kind="subtle" icon="add" onPress={() => setEdited({ from: { ...typedOf({}), ZipCodeDigits: zip } })}>
          Add a town
        </Button>
        <Button kind="subtle" icon="close" iconOnly onPress={onClose}>
          Close the list
        </Button>
      </div>
      {fault && <Bar kind="danger">{fault}</Bar>}
      {rows.length === 0 && <p className={styles.quiet}>No town.</p>}
      <ul>
        {rows.map((one) => {
          const town = [one.City, one.State].filter(Boolean).join(", ") || one.ZipCodeDigits;
          return (
            <li key={one.ZipCodeNum} className={styles.actions}>
              <span>{`${town}${one.IsFrequent ? " (freq)" : ""}`}</span>
              <Button kind="subtle" aria={{ "aria-label": `Use ${town}` }} onPress={() => onUse(one)}>
                Use
              </Button>
              <Button
                kind="subtle"
                aria={{ "aria-label": `Edit ${town}` }}
                busy={isReading}
                onPress={() => void edit(one)}
              >
                Edit
              </Button>
              <Button
                kind="subtle"
                aria={{ "aria-label": `Delete ${town}` }}
                busy={erase.isSaving || isReading}
                onPress={() => void remove(one)}
              >
                Delete
              </Button>
            </li>
          );
        })}
      </ul>
      {edited && (
        <TownForm
          key={edited.row?.ZipCodeNum ?? 0}
          {...edited}
          region={region}
          onDone={async () => {
            await again();
            setEdited(null);
          }}
          onCancel={() => setEdited(null)}
        />
      )}
    </section>
  );
}

function TownForm({
  from,
  row,
  region,
  onDone,
  onCancel,
}: Edited & { region: string; onDone: () => Promise<void>; onCancel: () => void }) {
  const create = useSave("createZipCode", { record: "the zip code" });
  const update = useSave("updateZipCode", { record: "the zip code" });
  const [now, setNow] = useState(from);
  const [fault, setFault] = useState("");
  useUnsaved(JSON.stringify(now) !== JSON.stringify(from));
  const put = (change: Partial<Typed>) => setNow({ ...now, ...change });
  const save = async () => {
    if (!now.ZipCodeDigits || !now.City || !now.State) return setFault(noTown);
    const Body = Object.fromEntries(
      Object.entries(now).filter(([name, value]) => value !== from[name as keyof Typed]),
    ) as Partial<Typed>;
    if (row && Object.keys(Body).length === 0) return onCancel();
    // newest: it was read when this form opened, and stays so until it closes
    const saved = row
      ? await update.save({ Path: { ZipCodeNum: row.ZipCodeNum }, Body }, { etag: row.etag })
      : await create.save({ Body: now });
    if (saved.ok) await onDone();
    else setFault(troubleText(saved.error));
  };
  return (
    <section aria-label={row ? "Edit Zip Code" : "Add Zip Code"} className={styles.towns}>
      <div className={styles.grid}>
        <TextField
          label={region === "CA" ? "Postal Code" : "Zip Code"}
          maxLength={20}
          value={now.ZipCodeDigits}
          onChange={(ZipCodeDigits) => put({ ZipCodeDigits })}
        />
        <TextField
          label="City"
          maxLength={100}
          value={now.City}
          onChange={(City) => put({ City: typed("City", City, region) })}
        />
        <TextField
          label={region === "CA" ? "Province" : "ST"}
          maxLength={20}
          value={now.State}
          onChange={(State) => put({ State: typed("State", State, region) })}
        />
      </div>
      <div className={styles.actions}>
        <CheckField label="Used Frequently" checked={now.IsFrequent} onChange={(IsFrequent) => put({ IsFrequent })} />
        <Button busy={create.isSaving || update.isSaving} onPress={() => void save()}>
          Save zip code
        </Button>
        <Button kind="subtle" onPress={onCancel}>
          Cancel zip code
        </Button>
      </div>
      {fault && <Bar kind="danger">{fault}</Bar>}
    </section>
  );
}
