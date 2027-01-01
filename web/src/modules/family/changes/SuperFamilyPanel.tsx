// SPDX-License-Identifier: AGPL-3.0-or-later
// Another family joins the super family that is shown.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { mayHaveGone } from "../../../app/open";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { FamilyPanel, faultText, type Given, type OfPatient, Options } from "../insurance/FamilyPanel";
import { nameFL } from "../words";
import { ActPanel } from "./ActPanel";
import { ChooseFamily, useChosenFamily } from "./ChooseFamily";
import { familyName, headChoices, headsAnother, inDoubt, joinedOf, joinFault } from "./changes";
import { SuperInsurance } from "./SuperInsurance";
import { useOffer } from "./useOffer";

type What = NonNullable<Operations["addToSuperFamily"]["Body"]["WhenHeadOfAnother"]>;
const title = "Add to the super family";

export const SuperFamilyPanel = (given: OfPatient) => (
  <FamilyPanel {...given} title={title}>
    {(loaded) => <Form {...loaded} />}
  </FamilyPanel>
);

function Form({ answer, lists, onScreen, onClose }: Given) {
  const chosen = useChosenFamily();
  const { family } = chosen;
  const [what, setWhat] = useState<What | null>(null);
  /** The server knows better than what was read a moment ago. */
  const [isHead, setHead] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const add = useSave("addToSuperFamily", { words: inDoubt });
  const tell = useTell();
  const { offer, offerThen } = useOffer(lists, onClose);
  useUnsaved(chosen.PatNum !== null && !add.isSaving && !offer);

  const head = family?.Members.find((one) => one.PatNum === family.Guarantor);
  const mustSay = isHead || (family !== undefined && headsAnother(family));
  const already = joinFault(answer.Family, family);
  const act = async () => {
    if (chosen.PatNum === null) return setFault("Please select a patient first.");
    // Nothing is decided before the chosen family is there: who comes along can only be seen before they join.
    if (!family) return setFault("The chosen family is still being read. Please try again in a moment.");
    if (already) return setFault(already);
    if (mustSay && !what) return setFault("Please choose what happens to the other super family.");
    const added = await add.save(
      {
        Path: { PatNum: chosen.PatNum },
        Body: { SuperFamily: answer.PatNum, ...(mustSay && what && { WhenHeadOfAnother: what }) },
      },
      { screens: [onScreen.screen] },
    );
    if (added.ok) {
      const who = familyName(family);
      tell({ kind: "done", text: `${who.charAt(0).toUpperCase()}${who.slice(1)} is in this super family now.` });
      return offerThen(answer.Family.SuperFamily, joinedOf(family, what));
    }
    if (added.error instanceof ApiError && added.error.code === "heads_super_family") return setHead(true);
    if (mayHaveGone(added.error)) onScreen.reread();
    setFault(faultText(added.error));
  };
  if (offer) return <SuperInsurance {...{ offer, onScreen, onClose }} />;
  return (
    <ActPanel title={title} word="Add" isBusy={add.isSaving} fault={fault} onAct={() => void act()} onClose={onClose}>
      <ChooseFamily
        label="Family to add"
        chosen={chosen}
        onChange={() => {
          setFault(null);
          setWhat(null);
          setHead(false);
        }}
      />
      {already && !fault && <Bar kind="warning">{already}</Bar>}
      {mustSay && !already && (
        <>
          <Bar kind="warning">{`${nameFL(head ?? {})} is the head of another super family.`}</Bar>
          <Options
            label="Would you like to move all members of that super family to this super family?"
            value={what}
            options={headChoices}
            onChange={(value) => {
              setFault(null);
              setWhat(value);
            }}
          />
        </>
      )}
    </ActPanel>
  );
}
