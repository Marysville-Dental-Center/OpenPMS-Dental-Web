// SPDX-License-Identifier: AGPL-3.0-or-later
// The image goes for good. There is no other copy, and a new one is another exposure for the patient: so it takes a panel of its own, with the
// image in it, and a reason.
import { useState } from "react";
import { useSidePanel } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { useDecisions } from "./deciding";
import { usePicture } from "./pictures";
import { CaptureFacts, notSeen, Stage, Whose } from "./Shown";
import { type ChosenProps, useInPanel } from "./useInPanel";
import { useWay } from "./useWay";
import { LONGEST } from "./words";

export function Discard({ capture, patient, lists, pictures, onOver, onPanel }: ChosenProps) {
  useInPanel(onPanel);
  const { close, mayLeave } = useSidePanel();
  const send = useWay(capture);
  const isSeen = Boolean(usePicture(pictures, capture.Image)?.address);
  const isRunning = [...useDecisions().decisions.values()].some(({ is }) => is === "Running");
  const [reason, setReason] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);

  const typed = reason.trim();
  const isLong = typed.length > LONGEST.Discard;
  const why = !isSeen ? notSeen : !typed ? "Type the reason first." : isLong ? "The reason is too long." : undefined;
  const discard = async () => {
    if (why) return;
    setTrouble(null);
    const became = await send({ way: "Discard", given: { Reason: typed } }, "");
    if (!became) return;
    setTrouble(became.trouble ?? null);
    if (!became.isOver) return;
    onOver();
    close();
  };
  return (
    <Panel
      title="Discard this image?"
      onClose={close}
      isUnsaved={typed !== ""}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          {/* Its own, as the panel's would stand behind the red one. It asks as the X does. */}
          <Button onPress={() => void mayLeave().then((isFree) => isFree && close())}>Cancel</Button>
          <Button kind="danger" busy={isRunning} why={why} onPress={() => void discard()}>
            Discard for good
          </Button>
        </>
      }
    >
      <Bar kind="warning">
        This is the only copy. It can't be brought back, and taking it anew is another exposure for the patient.
      </Bar>
      <Stage capture={capture} pictures={pictures} />
      <Whose capture={capture} patient={patient} />
      <CaptureFacts capture={capture} lists={lists} />
      <NoteField
        label="Reason"
        required
        rows={3}
        value={reason}
        hint="It stands in the audit trail, with the time, the computer and who took it."
        fault={isLong ? `At most ${LONGEST.Discard} letters.` : null}
        onChange={setReason}
      />
    </Panel>
  );
}
