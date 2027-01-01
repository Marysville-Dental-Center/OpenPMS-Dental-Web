// SPDX-License-Identifier: AGPL-3.0-or-later
// How an appointment will look with these rows, with a patient whom nobody knows.
import { fromArgb, readableInk } from "../../../ui/colors";
import styles from "./Views.module.css";
import { type Area, type Draft, hasGround, type Row } from "./view";

/** What stands there for the invented patient. Without one here it is the name of the row. */
const sample: Readonly<Record<string, string>> = {
  Address: "1 Example St",
  AddrNote: "Gate at the back",
  Age: "Age: 47",
  ASAP: "ASAP",
  AssistantAbbr: "HELP1",
  Birthdate: "01/05/1980",
  "Patient number and name": "912 Demo, Ines",
  "Patient number": "912",
  EstPatientPortion: "Est Patient Portion: $36.00",
  HmPhone: "Hm: 555-0100",
  Insurance: "Ins1: Example Carrier",
  Lab: "Lab ready",
  MedUrgNote: "Made-up note",
  NetProduction: "$146.00",
  Note: "Asks for a blanket",
  PatientName: "Demo, Ines",
  PatientNameF: "Ines",
  PatientNamePref: "Ines",
  PatNum: "912",
  PatNumAndName: "912 Demo, Ines",
  PremedFlag: "Premedicate",
  Procs: "Filling, EX001",
  ProcsColored: "Filling, EX001",
  Production: "$182.00",
  Provider: "GRAY",
  TimeAskedToArrive: "ArriveTime: 8:50 AM",
  WirelessPhone: "Wireless: 555-0101",
  WkPhone: "Wk: 555-0102",
};

const textOf = ({ kind, name }: Row): string =>
  // "VerifyIns[V]" shows as its letter.
  kind !== "element" ? `${name}: Yes` : (/\[(.)\]$/.exec(name)?.[1] ?? sample[name] ?? name);

export function Preview({ draft, color }: { draft: Draft; color: string }) {
  const partOf = (area: Area, isBeside: boolean) => {
    const rows = draft.rows.filter((row) => row.area === area && !(area !== "Main" && row.name === "ProcsColored"));
    return (
      <div className={`${styles[area]} ${isBeside ? styles.besides : ""}`}>
        {rows.map((row) => {
          const own = fromArgb(row.color) ?? "#000000";
          return (
            <span
              key={row.key}
              style={
                hasGround(row)
                  ? { backgroundColor: own, color: readableInk("#000000", own) }
                  : { color: readableInk(own) }
              }
            >
              {textOf(row)}
            </span>
          );
        })}
      </div>
    );
  };
  return (
    <div className={styles.appointment} style={{ borderLeftColor: color }}>
      {partOf("Main", false)}
      {partOf("UR", draft.StackBehavUR === "Horizontal")}
      {partOf("LR", draft.StackBehavLR === "Horizontal")}
    </div>
  );
}
