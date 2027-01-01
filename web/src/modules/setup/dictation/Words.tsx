// SPDX-License-Identifier: AGPL-3.0-or-later
// The words of an exam and their codes (FrmDictationSetup.Words.cs, FrmDictationWordEdit).
import { useState } from "react";
import { type Lists, useLists } from "../../../app/lists";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ChoiceField, Fields } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { useListsAgain, useSaid } from "../asking";
import { CodesField } from "../CodesField";
import { codeOf } from "../codes";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import look from "../preferences/Preferences.module.css";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import {
  allWords,
  type Choice,
  caseText,
  choicesText,
  codeFault,
  linesOf,
  nameOfValue,
  readChoices,
  valuesOf,
  withCode,
} from "./work";

const key = "DictationWorkCodes";
const findingKey = "DictationFindingCode";
const always = "-";
/** What a setting of the program can hold. */
const most = 4000;

type Line = Choice & { at: number };
const wordOf = (one: Choice) => allWords.find((of) => of.key === one.key);

export function Words() {
  const { lists, error, refetch } = useLists("ForkSettings", "ProcedureCodes", "Defs");
  return (
    <>
      {lists ? (
        <Table lists={lists} />
      ) : (
        <ListPage title="Words" where="Setup > Chart > Dictation" isReady={false} error={error} onRetry={refetch}>
          {null}
        </ListPage>
      )}
    </>
  );
}

function Table({ lists }: { lists: Lists<"ForkSettings" | "ProcedureCodes" | "Defs"> }) {
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save, isSaving } = useSave("savePreferences");
  const again = useListsAgain();
  const said = useSaid();
  const storedOf = (name: string) => lists.ForkSettings.find(({ SettingKey }) => SettingKey === name)?.SettingValue;
  const stored = storedOf(key) ?? "";
  const read = readChoices(stored);
  const finding = (storedOf(findingKey) ?? "").trim();
  const [typed, setTyped] = useState<readonly Choice[] | null>(null);
  const [typedFinding, setFinding] = useState<string | null>(null);
  const choices = typed ?? read ?? [];
  const nowFinding = typedFinding ?? finding;
  const hasOther = typed !== null && choicesText(typed) !== choicesText(read ?? []);
  const isChanged = hasOther || nowFinding !== finding;
  useUnsaved(isChanged);
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  // A code whose category is hidden can't be entered.
  const offered = lists.ProcedureCodes.filter(
    ({ ProcCat }) => !lists.Defs.find(({ DefNum }) => DefNum === ProcCat)?.IsHidden,
  );
  const lines: readonly Line[] = linesOf(choices).map((one, at) => ({ ...one, at }));
  const nameOf = (one: Choice) => [wordOf(one)?.name, caseText(one)].filter(Boolean).join(", ");
  const without = lines.filter(({ code }) => !code).length;
  const isLong = choicesText(choices).length > most;
  const edit = (line: Line) =>
    void open(
      <WordPanel
        key={`${line.at} ${line.code}`}
        line={line}
        codes={offered}
        readOnly={readOnly}
        onTake={(next) => setTyped(withCode(choices, next))}
        onClose={close}
      />,
      // The codes that one has taken already stay, and are saved together.
      { keepsPage: true },
    );
  const store = async () => {
    const ProgramSettings = [
      ...(hasOther ? [{ SettingKey: key, SettingValue: choicesText(choices), ValueOld: storedOf(key) ?? null }] : []),
      ...(nowFinding !== finding
        ? [{ SettingKey: findingKey, SettingValue: nowFinding, ValueOld: storedOf(findingKey) ?? null }]
        : []),
    ];
    const sent = await save({ Body: { ProgramSettings } });
    again("ForkSettings");
    if (!said(sent, "The codes are saved.")) return;
    setTyped(null);
    setFinding(null);
  };
  return (
    <>
      <ListPage
        title="Words"
        where="Setup > Chart > Dictation"
        about="The kinds of work said at an exam, and the codes they are charted with."
        isReady
        error={null}
        onRetry={() => {}}
      >
        {read === null && (
          <Bar kind="warning">What is saved can't be read, so no code counts. Saving writes it anew.</Bar>
        )}
        <p className={styles.quiet}>
          {`${lines.length - without} of ${lines.length} have a code. For what has none the Windows app takes the one from your auto codes and buttons, or asks when it is said.`}
        </p>
        <EditList<Line>
          label="Kinds of work"
          rows={lines}
          rowKey={({ at }) => at}
          nameOf={nameOf}
          isQuiet={({ code }) => !code}
          onOpen={edit}
          columns={[
            { id: "word", head: "Kind of work", kind: "show", show: (one) => wordOf(one)?.name },
            { id: "case", head: "Case", kind: "show", show: caseText },
            { id: "code", head: "Code", width: "6rem", kind: "show", show: ({ code }) => code || "None" },
            {
              id: "text",
              head: "Your description",
              kind: "show",
              isExtra: true,
              show: ({ code }) =>
                code &&
                (codeOf(offered, code)?.Descript ?? <Mark kind="attention">Not in your list any more, or hidden</Mark>),
            },
          ]}
          menu={(line) => [
            { text: readOnly ? "Open" : "Edit", onSelect: () => edit(line) },
            {
              text: "Take Code Away",
              ...allowed,
              ...(!line.code && { why: "It has none." }),
              onSelect: () => setTyped(withCode(choices, { ...line, code: "" })),
            },
          ]}
        />
      </ListPage>
      <Card title="Findings">
        <CodesField
          label="Code for a finding with no treatment planned"
          hint="Without one a finding is a line in the visit's note only."
          isOne
          codes={offered}
          value={nowFinding ? [nowFinding] : []}
          readOnly={readOnly}
          onChange={([next = ""]) => setFinding(next)}
        />
      </Card>
      {isChanged && (
        <section aria-label="What you changed" className={look.bar}>
          <strong role="status">Changed</strong>
          {isLong && <span className={look.fault}>There are too many choices of codes. Take some away.</span>}
          <Button
            kind="primary"
            busy={isSaving}
            {...(isLong && { why: "There are too many choices of codes." })}
            onPress={() => void store()}
          >
            Save
          </Button>
          <Button
            onPress={() => {
              setTyped(null);
              setFinding(null);
            }}
          >
            Discard
          </Button>
        </section>
      )}
    </>
  );
}

function WordPanel({
  line,
  codes,
  readOnly,
  onTake,
  onClose,
}: {
  line: Line;
  codes: Lists<"ProcedureCodes">["ProcedureCodes"];
  readOnly: boolean;
  /** It counts on the page, and is saved there. */
  onTake: (next: Choice) => void;
  onClose: () => void;
}) {
  const of = wordOf(line);
  if (!of) return null;
  const { at: _, ...first } = line;
  const fields = [
    ["surfaces", "Surfaces"],
    ["position", "Tooth"],
    ["arch", "Arch"],
    ["dentition", "Teeth"],
  ] as const;
  return (
    <RecordPanel<Choice>
      title="Code for a Kind of Work"
      about={of.name}
      first={first}
      readOnly={readOnly}
      faultOf={({ code }) => codeFault(of, codeOf(codes, code))}
      onSave={async (next) => {
        onTake(next);
        return null;
      }}
      onClose={onClose}
      fields={() => [
        {
          kind: "own",
          label: "Code",
          show: ({ code }, set) => (
            <CodesField
              label="Procedure Code"
              isOne
              codes={codes}
              value={code ? [code] : []}
              readOnly={readOnly}
              onChange={([next = ""]) => set({ code: next })}
            />
          ),
        },
        {
          kind: "own",
          label: "When",
          show: (draft, set) => (
            <Fields>
              {fields.flatMap(([name, label]) => {
                const values = valuesOf(of, name);
                if (values.length === 0) return [];
                return [
                  <ChoiceField
                    key={name}
                    label={label}
                    readOnly={readOnly}
                    value={draft[name] || always}
                    choices={[
                      { value: always, text: "Always" },
                      ...values.map((value) => ({ value, text: nameOfValue(name, value) })),
                    ]}
                    onChange={(next) => set({ [name]: next === always ? "" : next })}
                  />,
                ];
              })}
            </Fields>
          ),
        },
      ]}
    />
  );
}
