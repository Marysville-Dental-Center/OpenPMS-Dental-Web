// SPDX-License-Identifier: AGPL-3.0-or-later
// A new planned appointment: which of the planned procedures the next visit is for. Length and providers come from the procedures; whatever else
// it needs is changed in the appointment itself.
import { useState } from "react";
import { useSidePanel } from "../../../app/panel";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { NoteField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { Rows, TickRow } from "../../../ui/Rows";
import { type Live, useNow } from "../live";
import { dayOf } from "../rows";
import { counted } from "../saves";
import { type Planned, toPlan } from "./planned";
import { usePlanned } from "./usePlanned";

export function NewPlannedPanel({
  live,
  planned,
  marked,
}: {
  live: Live;
  planned: readonly Planned[];
  /** Those that are marked in the progress notes. */
  marked: ReadonlySet<number>;
}) {
  const { close } = useSidePanel();
  const { PatNum, lines, lists } = useNow(live);
  const { create, isSaving } = usePlanned(PatNum, planned);
  const all = toPlan([...lines.values()], lists);
  const [ticked, setTicked] = useState<ReadonlySet<number>>(marked);
  const [note, setNote] = useState("");
  const chosen = all.filter(({ row }) => ticked.has(row.ObjectNum));
  const make = async () => {
    const ProcNums = chosen.map(({ row }) => row.ObjectNum);
    if (await create(ProcNums, note)) close();
  };
  const tick = (number: number, is: boolean) =>
    setTicked((now) => new Set(is ? [...now, number] : [...now].filter((one) => one !== number)));
  return (
    <Panel
      title="New planned appointment"
      about="The next visit, before it has a time"
      onClose={close}
      isUnsaved={note.trim() !== ""}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            onPress={() => void make()}
            {...(chosen.length === 0 && { why: "Tick what is to be done then." })}
          >
            {chosen.length > 0 ? `Plan ${counted(chosen.length, "procedure")}` : "Plan"}
          </Button>
          <Button onPress={close}>Cancel</Button>
        </>
      }
    >
      <Section title="Procedures">
        {all.length === 0 ? (
          <p>Every planned procedure is on a planned appointment already, or none is planned.</p>
        ) : (
          <Rows label="Planned procedures">
            {all.map((line) => {
              const { ObjectNum, Procedure: procedure } = line.row;
              const isOn = procedure?.AptNum
                ? `on an appointment ${shortDate(dayOf(procedure.AptDateTime))}`.trim()
                : "";
              return (
                <TickRow
                  key={ObjectNum}
                  title={[line.tooth && `#${line.tooth}`, line.surfaces, line.description].filter(Boolean).join(" ")}
                  about={[line.priority && `Priority ${line.priority}`, line.code, isOn].filter(Boolean).join(" · ")}
                  checked={ticked.has(ObjectNum)}
                  onChange={(is) => tick(ObjectNum, is)}
                />
              );
            })}
          </Rows>
        )}
      </Section>
      <NoteField kind="Appointment" label="Note" value={note} onChange={setNote} />
    </Panel>
  );
}
