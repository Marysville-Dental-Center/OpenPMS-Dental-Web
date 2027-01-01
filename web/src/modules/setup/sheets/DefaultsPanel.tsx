// SPDX-License-Identifier: AGPL-3.0-or-later
// The usual layouts of the practice and of its clinics. What one has chosen for several clinics is saved together.

import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { type Clinics, useClinics } from "../../../app/clinics";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { ChoiceField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { Loading, Unread } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import * as rules from "./usual";

const title = "Default Layouts";

export function DefaultsPanel() {
  const { lists, error, refetch } = useLists(...rules.listsOfUsual);
  const clinics = useClinics(lists);
  const { close } = useSidePanel();
  if (lists && clinics) return <Defaults lists={lists} clinics={clinics} />;
  return (
    <Panel title={title} onClose={close}>
      {error ? <Unread onRetry={() => void refetch()} /> : <Loading />}
    </Panel>
  );
}

type Read = NonNullable<ReturnType<typeof useLists<(typeof rules.listsOfUsual)[number]>>["lists"]>;

/** The preferences as the server has them now. Nothing when they can't be read. */
async function readAgain(memory: QueryClient): Promise<Pick<Read, "Prefs" | "ClinicPrefs"> | null> {
  const keyOf = (name: string) => ["getReferenceData", name];
  const names = ["Prefs", "ClinicPrefs"];
  await Promise.all(names.map((name) => memory.invalidateQueries({ queryKey: keyOf(name) })));
  const [Prefs, ClinicPrefs] = names.map((name) =>
    memory.getQueryState(keyOf(name))?.isInvalidated
      ? undefined
      : memory.getQueryData<{ rows: unknown }>(keyOf(name))?.rows,
  );
  return Prefs && ClinicPrefs ? ({ Prefs, ClinicPrefs } as Pick<Read, "Prefs" | "ClinicPrefs">) : null;
}

function Defaults({ lists, clinics }: { lists: Read; clinics: Clinics }) {
  const { close } = useSidePanel();
  const [stored, setStored] = useState(() => rules.storedOf(lists));
  const [chosen, setChosen] = useState<rules.Chosen>({});
  const [clinic, setClinic] = useState(0);
  const [wrong, setWrong] = useState<string | null>(null);
  /** What others have stored meanwhile where one has chosen too. */
  const [theirs, setTheirs] = useState<readonly string[]>([]);
  const memory = useQueryClient();
  const practice = useSave("savePreferences");
  const ofClinic = useSave("setClinicPrefs");
  const again = useListsAgain();
  const tell = useTell();
  const needs = useRights().missing("Setup");
  const readOnly = Boolean(needs.needs || needs.why);
  const isUnsaved = rules.hasChanges(stored, chosen);
  useUnsaved(isUnsaved);

  const save = async (): Promise<boolean> => {
    setWrong(null);
    setTheirs([]);
    let now = stored;
    const refuse = async (error: unknown, whose: string) => {
      // What is saved already isn't sent again.
      setStored(now);
      const rows = await readAgain(memory);
      if (rows) {
        // What stands there now shows, and what one has chosen stays.
        const newest = rules.storedOf(rows);
        setStored(newest);
        setTheirs(
          rules.metBy(now, newest, chosen).map(({ clinic: one, usual, value }) => {
            const choices = rules.choicesOf(lists, usual, { stored: newest, chosen: {}, clinic: one });
            const text = choices.find((choice) => choice.value === (value ?? rules.asPractice))?.text ?? "";
            return `${one === 0 ? "" : `${clinics.nameOf(one)}, `}${usual.label}: ${text}`;
          }),
        );
      }
      setWrong(`${whose} ${faultText(error)}`);
      return false;
    };
    // First those of the clinics that go back to the practice's are right only by what the practice has then.
    const Items = rules.practiceItems(stored, chosen);
    const all = rules.clinicsIn(chosen).map((ClinicNum) => ({
      ClinicNum,
      Items: rules.clinicItems(stored, chosen, ClinicNum),
    }));
    if (Items.length > 0) {
      const saved = await practice.save({ Body: { Items } });
      if (!saved.ok) return refuse(saved.error, "The practice's defaults aren't saved.");
      const values = Object.fromEntries(Items.map(({ PrefName, ValueString }) => [PrefName, ValueString]));
      now = { ...now, practice: { ...now.practice, ...values } };
    }
    for (const Body of all) {
      if (Body.Items.length === 0) continue;
      const saved = await ofClinic.save({ Body });
      if (!saved.ok) return refuse(saved.error, `The defaults of ${clinics.nameOf(Body.ClinicNum)} aren't saved.`);
      const own = { ...now.clinics[Body.ClinicNum] };
      for (const { PrefName, ValueString } of Body.Items) {
        if (ValueString === null) delete own[PrefName];
        else own[PrefName] = ValueString;
      }
      now = { ...now, clinics: { ...now.clinics, [Body.ClinicNum]: own } };
    }
    again("Prefs", "ClinicPrefs");
    tell({ kind: "done", text: "The default layouts are saved." });
    close();
    return true;
  };
  const field = (one: rules.Usual, whose: number) => (
    <ChoiceField
      key={one.name}
      label={one.label}
      value={rules.valueNow(stored, chosen, whose, one.name) ?? rules.asPractice}
      choices={rules.choicesOf(lists, one, { stored, chosen, clinic: whose })}
      readOnly={readOnly}
      onChange={(value) =>
        setChosen({
          ...chosen,
          [whose]: { ...chosen[whose], [one.name]: value === rules.asPractice ? null : value },
        })
      }
    />
  );
  return (
    <Panel
      title={title}
      about="Which layout is taken when nobody chooses one"
      message={
        wrong && (
          <Bar kind="danger">
            {wrong}
            {theirs.length > 0 && ` Stored now: ${theirs.join("; ")}. Save again to put yours in their place.`}
          </Bar>
        )
      }
      {...(!readOnly && { onSave: save })}
      isSaving={practice.isSaving || ofClinic.isSaving}
      isUnsaved={isUnsaved}
      onClose={close}
    >
      <Section title="The whole practice">
        {rules.usuals.filter(({ byClinic }) => !byClinic).map((one) => field(one, 0))}
      </Section>
      <Section title={clinics.isOn ? "By clinic" : "Also"}>
        {clinics.isOn && (
          <ChoiceField
            label="Clinic"
            value={clinic}
            choices={[
              { value: 0, text: "The practice" },
              ...clinics.shown.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
            ]}
            onChange={setClinic}
          />
        )}
        {rules.usuals.filter(({ byClinic }) => byClinic).map((one) => field(one, clinic))}
      </Section>
    </Panel>
  );
}
