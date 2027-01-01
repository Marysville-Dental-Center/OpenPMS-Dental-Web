// SPDX-License-Identifier: AGPL-3.0-or-later
// Another provider for an appointment on the pinboard, and the length that its procedures take with them (PinBoard.menuItemProv_Click).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { wordsFor } from "../../../app/problems";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { type Appointment, type BookLists, lengthOf } from "../book/answers";
import { stepOf } from "../book/Book";
import { patternFor } from "../move/rules";
import { providerChoices } from "../providers";
import { screensOf } from "../saved";

export function ChangeProvider({
  appointment,
  name,
  lists,
  onClose,
}: {
  /** As it was when it was opened: what somebody else does to it meanwhile is refused and said. */
  appointment: Appointment;
  name: string;
  lists: BookLists;
  onClose: () => void;
}) {
  const memory = useQueryClient();
  const tell = useTell();
  const { missing } = useRights();
  const saveAsking = useSaveAsking();
  const { save, isSaving } = useSave("changeAppointmentProvider");
  const { lists: times } = useLists("ProcedureCodes", "ProcCodeNotes");
  const { IsHygiene, ProvNum, ProvHyg, CodeNums, Pattern, TimeLocked } = appointment;
  const first = IsHygiene ? ProvHyg : ProvNum;
  const [chosen, setChosen] = useState(first);
  // One whose length is locked keeps it, unless somebody says otherwise.
  const [isLength, setLength] = useState(!TimeLocked);
  const [trouble, setTrouble] = useState("");
  const mayResize = !missing("AppointmentResize").needs;
  const isOther = chosen !== null && chosen !== first;
  const pattern =
    isOther && times && mayResize
      ? patternFor(
          CodeNums,
          { ProvNum: IsHygiene ? ProvNum : chosen, ProvHyg: IsHygiene ? chosen : ProvHyg },
          times,
          lists.Prefs,
          stepOf(lists),
        )
      : Pattern;
  const [length, before] = [lengthOf({ Pattern: pattern }), lengthOf(appointment)];
  const why = !isOther
    ? "Choose another provider first."
    : mayResize && !times
      ? "The length for the new provider is being looked up."
      : undefined;
  const store = async () => {
    if (chosen === null) return;
    setTrouble("");
    const { saved } = await saveAsking<"changeAppointmentProvider">((Answers) =>
      save(
        {
          Path: { AptNum: appointment.AptNum },
          Body: { ProvNum: chosen, ...(isLength && pattern !== Pattern && { Pattern: pattern }), Answers },
        },
        { etag: appointment.ETag, screens: screensOf(memory) },
      ),
    );
    if (saved.ok) {
      tell({
        kind: "done",
        text: `${name}: ${lists.Providers.find((one) => one.ProvNum === chosen)?.Abbr ?? "the provider"} now`,
      });
      onClose();
    } else if (!isCancelled(saved.error)) setTrouble(wordsFor(saved.error));
  };
  return (
    <Panel
      title="Change Provider"
      about={name}
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} {...(why && { why })} onPress={() => void store()}>
            Save
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      <PickField
        label={IsHygiene ? "Hygienist" : "Provider"}
        value={chosen}
        choices={providerChoices(lists.Providers)}
        showHidden="Show all"
        onChange={setChosen}
      />
      {pattern !== Pattern && (
        <>
          <p>
            {length === before
              ? "With this provider the provider's time within it is another one."
              : `With this provider its procedures take ${length} minutes.`}
            {TimeLocked && " Its length is locked."}
          </p>
          <Segments
            label="Length"
            value={isLength ? "change" : "keep"}
            segments={[
              { value: "change", text: length === before ? "Change it" : `${length} minutes` },
              { value: "keep", text: length === before ? "Keep it" : `Keep ${before}` },
            ]}
            onChange={(value) => setLength(value === "change")}
          />
        </>
      )}
    </Panel>
  );
}
