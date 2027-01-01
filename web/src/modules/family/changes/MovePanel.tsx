// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient goes to another family, or begins a new one.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { mayHaveGone } from "../../../app/open";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { Section } from "../../../ui/Panel";
import { FamilyPanel, faultText, type Given, type OfPatient, Options } from "../insurance/FamilyPanel";
import { nameFL } from "../words";
import { ActPanel } from "./ActPanel";
import { ChooseFamily, useChosenFamily } from "./ChooseFamily";
import { familyName, moveFacts, moveFault, type Way } from "./changes";
import { SuperInsurance } from "./SuperInsurance";
import { useOffer } from "./useOffer";

const collections =
  "The guarantor of this family has been sent to TSI for a past due balance. Moving a family member could change the balance and result in a charge by TSI. We recommend canceling TSI professional collection before moving a family member.";

/** `PatNum` is who goes; the page beside may be that of somebody else in the family. */
export const MovePanel = ({ of, ...given }: OfPatient & { of: number }) => (
  <FamilyPanel {...given} title="Move to another family">
    {(loaded) => <Form {...loaded} of={of} />}
  </FamilyPanel>
);

function Form({ answer, lists, onScreen, onClose, of }: Given & { of: number }) {
  const { Family } = answer;
  const isGuarantor = Family.Guarantor === of;
  const member = Family.Members.find((one) => one.PatNum === of);
  // Kept, as after a move whose answer was lost the patient isn't among them any more.
  const [name] = useState(() => nameFL(member ?? {}));
  const [way, setWay] = useState<Way>("existing");
  const chosen = useChosenFamily();
  const [fault, setFault] = useState<string | null>(null);
  const move = useSave("movePatient", { record: "the move" });
  const ask = useAsk();
  const tell = useTell();
  const { offer, offerThen } = useOffer(lists, onClose);
  useUnsaved(chosen.PatNum !== null && !move.isSaving && !offer);

  const isNew = way === "new";
  const same = isNew ? undefined : moveFault(Family, chosen.family);
  const send = (ConfirmedCollections: boolean) =>
    move.save(
      {
        Path: { PatNum: of },
        Body: { Guarantor: isNew ? null : chosen.PatNum, ...(ConfirmedCollections && { ConfirmedCollections }) },
      },
      { screens: [onScreen.screen] },
    );
  const act = async () => {
    if (!isNew && chosen.PatNum === null) return setFault("Please select a patient first.");
    if (same) return setFault(same);
    let moved = await send(false);
    if (!moved.ok && moved.error instanceof ApiError && moved.error.code === "sent_to_collections") {
      const question = { title: "Continue with the move?", text: collections, yes: "Move", isCareful: true };
      if (!(await ask(question))) return;
      moved = await send(true);
    }
    if (!moved.ok) {
      if (mayHaveGone(moved.error)) onScreen.reread();
      return setFault(faultText(moved.error));
    }
    const where = isNew ? "a family of their own" : chosen.family ? familyName(chosen.family) : "the other family";
    tell({ kind: "done", text: `${name} is in ${where} now.` });
    // The super family stays with who begins a new family in it.
    await offerThen(isNew ? Family.SuperFamily : null, [{ Guarantor: of, name }]);
  };
  if (offer) return <SuperInsurance {...{ offer, onScreen, onClose }} />;
  return (
    <ActPanel
      title={`Move ${name} to another family`}
      word="Move"
      isBusy={move.isSaving}
      fault={fault}
      onAct={() => void act()}
      onClose={onClose}
    >
      <Options<Way>
        label="Where to"
        value={way}
        options={[
          { value: "existing", title: "To an existing family", about: "Choose it below" },
          {
            value: "new",
            title: "To a new family",
            about: `${name} becomes its guarantor`,
            why: isGuarantor ? `${name} is a guarantor already` : undefined,
          },
        ]}
        onChange={(value) => {
          setFault(null);
          setWay(value);
        }}
      />
      {!isNew && <ChooseFamily label="Family" chosen={chosen} onChange={() => setFault(null)} />}
      {!member && <Bar kind="info">{`${name} isn't in this family any more.`}</Bar>}
      {same && !fault && <Bar kind="warning">{same}</Bar>}
      <Section title="What happens">
        <Facts facts={moveFacts(isGuarantor, way)} />
      </Section>
    </ActPanel>
  );
}
