// SPDX-License-Identifier: AGPL-3.0-or-later
// A site that the list doesn't have yet. It is added at once, and the patient has it then; the patient's own Save keeps that.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { spaced } from "../words";
import { providers } from "./choices";
import styles from "./Edit.module.css";
import { type Form, troubleText } from "./form";
import { useListAgain } from "./list-again";
import { same } from "./lists";
import { typed } from "./typing";
import { NewZip, useZip, ZipField } from "./ZipField";

type Place = Schemas["PlaceOfService"];
const places = Object.keys({
  Office: 0,
  PatientsHome: 1,
  InpatHospital: 2,
  OutpatHospital: 3,
  SkilledNursFac: 4,
  CustodialCareFacility: 5,
  OtherLocation: 6,
  MobileUnit: 7,
  School: 8,
  MilitaryTreatFac: 9,
  FederalHealthCenter: 10,
  PublicHealthClinic: 11,
  RuralHealthClinic: 12,
  EmergencyRoomHospital: 13,
  AmbulatorySurgicalCenter: 14,
  TelehealthOutsideHome: 15,
  TelehealthInHome: 16,
  OutreachSiteOrStreet: 17,
} satisfies Record<Place, number>) as readonly Place[];

const empty = {
  Description: "",
  PlaceService: "Office" as Place,
  ProvNum: null as number | null,
  Address: "",
  Address2: "",
  City: "",
  State: "",
  Zip: "",
  Note: "",
};

export function NewSite({ form: { lists, region, change }, onClose }: { form: Form; onClose: () => void }) {
  const { save, isSaving } = useSave("createSite", { record: "the site" });
  const again = useListAgain("Sites");
  const [now, setNow] = useState(empty);
  const [fault, setFault] = useState("");
  useUnsaved(JSON.stringify(now) !== JSON.stringify(empty));
  const put = (more: Partial<typeof empty>) => setNow((before) => ({ ...before, ...more }));
  const zip = useZip(now, lists.ZipCodes, put);
  const add = async () => {
    if (!now.Description) return setFault("Description cannot be blank.");
    // The patient's field names the site, so two of one name couldn't be told apart there.
    if (lists.Sites.some((one) => same(one.Description, now.Description)))
      return setFault("The list has a site of this name already.");
    const added = await save({ Body: now });
    if (!added.ok) return setFault(troubleText(added.error));
    await again();
    change({ Site: now.Description });
    onClose();
  };
  const text = (name: "Description" | "Address" | "Address2" | "City" | "State", label: string, maxLength: number) => (
    <TextField
      label={label}
      maxLength={maxLength}
      value={now[name]}
      onChange={(value) => put({ [name]: name === "Description" ? value : typed(name, value, region) })}
    />
  );
  return (
    <section aria-label="Add a site" className={styles.towns}>
      <strong>Add a site</strong>
      <div className={styles.grid}>
        {text("Description", "Description", 255)}
        <ChoiceField
          label="Place of Service"
          value={now.PlaceService}
          choices={places.map((value) => ({ value, text: spaced(value) }))}
          onChange={(PlaceService) => put({ PlaceService })}
        />
        <PickField
          label="Provider"
          value={now.ProvNum}
          choices={providers(lists, 0, 0)}
          none="None"
          canBeNone
          onChange={(ProvNum) => put({ ProvNum })}
        />
        {text("Address", "Address", 100)}
        {text("Address2", "Address2", 100)}
        <ZipField label="Zip" now={now} all={lists.ZipCodes} onChange={put} zip={zip} onFault={setFault} />
        {text("City", "City", 100)}
        {text("State", region === "CA" ? "Province" : "ST", 100)}
      </div>
      <NewZip now={now} zip={zip} all={lists.ZipCodes} region={region} onChange={put} />
      <NoteField label="Note" rows={2} value={now.Note} onChange={(Note) => put({ Note })} />
      {fault && <Bar kind="danger">{fault}</Bar>}
      <div className={styles.actions}>
        <Button busy={isSaving} onPress={() => void add()}>
          Add site
        </Button>
        <Button kind="subtle" onPress={onClose}>
          Cancel site
        </Button>
        <span className={styles.quiet}>It is added at once, without Save.</span>
      </div>
    </section>
  );
}
