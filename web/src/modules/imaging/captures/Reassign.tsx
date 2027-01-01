// SPDX-License-Identifier: AGPL-3.0-or-later
// The image goes to another patient than the one it was taken for. Nobody is filled in: one finds the patient, sees both with their birth
// dates, and says why. It stands by itself there, without mount and teeth.
import { useState } from "react";
import { defsOf } from "../../../app/lists";
import { PatientField } from "../../../app/PatientField";
import { useSidePanel } from "../../../app/panel";
import { nameOf, type PatientRow } from "../../../app/patient";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField, NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import styles from "./Captures.module.css";
import { useDecisions } from "./deciding";
import { usePicture } from "./pictures";
import { CaptureFacts, notSeen, Stage, Whose } from "./Shown";
import { type ChosenProps, useInPanel } from "./useInPanel";
import { useWay } from "./useWay";
import { aboutPerson, isPart, LONGEST, partWords } from "./words";

export function Reassign({ capture, patient, lists, pictures, onOver, onPanel }: ChosenProps) {
  useInPanel(onPanel);
  const { close } = useSidePanel();
  const send = useWay(capture);
  const isSeen = Boolean(usePicture(pictures, capture.Image)?.address);
  const isRunning = [...useDecisions().decisions.values()].some(({ is }) => is === "Running");
  const [to, setTo] = useState<PatientRow | null>(null);
  const [category, setCategory] = useState<number | null>(null);
  const [provider, setProvider] = useState<number | null>(capture.ProvNum);
  const [reason, setReason] = useState("");
  const [isWanted, setWanted] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);

  const isSame = capture.IsPatientSure && to?.PatNum === capture.PatNum;
  const typed = reason.trim();
  const isLong = typed.length > LONGEST.Reassign;
  const why = !isSeen
    ? notSeen
    : !to
      ? "Find the other patient first."
      : isSame
        ? "The image was taken for this patient. Use Assign."
        : category === null
          ? "Choose a category first."
          : !typed
            ? "Type the reason first."
            : isLong
              ? "The reason is too long."
              : isPart(capture) && !isWanted
                ? "Say first that the image is wanted as it is."
                : undefined;
  const reassign = async () => {
    if (why || !to || category === null) return;
    setTrouble(null);
    const given = {
      PatNum: to.PatNum,
      Reason: typed,
      DocCategory: category,
      ...(provider !== null && { ProvNum: provider }),
      ...(isWanted && { AsItIs: true }),
    };
    const became = await send({ way: "Reassign", given }, nameOf(to));
    if (!became) return;
    setTrouble(became.trouble ?? null);
    if (!became.isOver) return;
    onOver();
    close();
  };
  return (
    <Panel
      title="Reassign"
      about="To another patient than the one it was taken for"
      onClose={close}
      isUnsaved={to !== null || typed !== ""}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button kind="primary" busy={isRunning} why={why} onPress={() => void reassign()}>
            {to && !isSame ? `Reassign to ${nameOf(to)}` : "Reassign"}
          </Button>
          <Button onPress={close}>Cancel</Button>
        </>
      }
    >
      <Stage capture={capture} pictures={pictures} />
      <h3 className={styles.head}>Taken for</h3>
      <Whose capture={capture} patient={patient} />
      <CaptureFacts capture={capture} lists={lists} />
      <PatientField
        label="Reassign to"
        required
        value={to?.PatNum ?? null}
        fault={isSame ? "The image was taken for this patient. Use Assign." : null}
        onChange={(_, row) => {
          setTo(row);
          setTrouble(null);
        }}
      />
      {to && !isSame && (
        <div className={styles.whose}>
          <strong>{nameOf(to)}</strong>
          <span>{aboutPerson(to)}</span>
        </div>
      )}
      <ChoiceField
        label="Category"
        required
        value={category}
        none="Choose"
        choices={defsOf(lists?.Defs ?? [], "ImageCats").map(({ DefNum, ItemName }) => ({
          value: DefNum,
          text: ItemName,
        }))}
        onChange={setCategory}
      />
      <PickField
        label="Provider"
        value={provider}
        canBeNone
        none="None"
        showHidden="Show all"
        choices={(lists?.Providers ?? []).map(({ ProvNum, Abbr, FName, LName, IsHidden }) => ({
          value: ProvNum,
          short: Abbr,
          text: `${FName} ${LName}`.trim(),
          isHidden: IsHidden,
        }))}
        onChange={setProvider}
      />
      <NoteField
        label="Reason"
        required
        rows={3}
        value={reason}
        hint="It stands in the audit trail of both patients."
        fault={isLong ? `At most ${LONGEST.Reassign} letters.` : null}
        onChange={setReason}
      />
      {isPart(capture) && (
        <Bar kind="warning">
          <p>{partWords(capture)}</p>
          <CheckField label="It is wanted as it is" checked={isWanted} onChange={setWanted} />
        </Bar>
      )}
    </Panel>
  );
}
