// SPDX-License-Identifier: AGPL-3.0-or-later
// One layout of an eForm (FrmEFormDefEdit): the form as a patient gets it, on which one works, and beside it what is chosen and the layout itself.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Link } from "../../../../app/Link";
import { prefOf, useLists } from "../../../../app/lists";
import { useTell } from "../../../../app/notice";
import { useRights } from "../../../../app/rights";
import { Bar } from "../../../../ui/Bar";
import { Button } from "../../../../ui/Button";
import { Card, PageHead } from "../../../../ui/Card";
import { useAsk } from "../../../../ui/Dialog";
import { ChoiceField, SwitchField } from "../../../../ui/Field";
import { useKeys } from "../../../../ui/keys";
import { MenuButton } from "../../../../ui/Menu";
import { Segments } from "../../../../ui/Segments";
import { Loading, Unread } from "../../../../ui/States";
import { goesWithAnswer, ofOthers } from "./begun";
import { Canvas, Trial } from "./Canvas";
import { ConditionCard } from "./ConditionCard";
import { marksOf } from "./conditions";
import { deletedIn, isUnsaved as isOther, type Whole } from "./draft";
import styles from "./Editor.module.css";
import { type Kinds, useKinds } from "./kinds";
import { LabelCard } from "./LabelCard";
import { isList, ListQuestion } from "./ListQuestion";
import { isKnown, kindOf, languageName, languagesIn, titleOf } from "./layout";
import { isForMinor, type Way } from "./order";
import { PlaceCard } from "./PlaceCard";
import { Properties } from "./Properties";
import { isQuestion, QuestionCard } from "./QuestionCard";
import { type FieldType, newField, withInsuranceFields } from "./question";
import { ChosenCard, ClashesCard, ListCard } from "./Side";
import { TextsCard } from "./TextsCard";
import { countIn, languagesOfPractice } from "./texts";
import { type DeskWork, useDesk } from "./useDesk";
import { type LayoutWork, useLayout } from "./useLayout";

const list = "/setup/forms?view=eforms";
const addressOf = (EFormDefNum: number): string => `/setup/forms/eforms/${EFormDefNum}`;
const Back = () => (
  <Link to={list} className={styles.back}>
    ‹ eForms
  </Link>
);

export function EFormEditor({ number }: { number: number }) {
  const { work, error, retry } = useLayout(number);
  if (work) return <Opened work={work} />;
  return (
    <div className={styles.whole}>
      <PageHead title="eForm">
        <Back />
      </PageHead>
      {error ? <Unread onRetry={retry}>This eForm couldn't be read.</Unread> : <Loading />}
    </div>
  );
}

/** In the order of the old buttons. */
const made: readonly FieldType[] = [
  ...(["TextField", "Label", "DateField", "CheckBox", "RadioButtons", "SigBox"] as const),
  ...(["MedicationList", "PatientList", "InsPick", "PageBreak"] as const),
];
function AddButton({ kinds: { kind }, desk }: { kinds: Kinds; desk: DeskWork }) {
  const ask = useAsk();
  const add = async (type: FieldType) => {
    // A field needs nothing of the server to begin with; what it says of one counts.
    const of = kind?.FieldTypes.find((one) => one.FieldType === type);
    const field = newField(type, desk.items, of?.New);
    const more = of?.Links.find((one) => type === "InsPick" && one.DbLink === field.DbLink)?.Fields ?? [];
    const isWanted =
      more.length > 0 &&
      (await ask({
        title: "Also add the questions about a new insurance?",
        text: "The subscriber and the insurance fields. They show when New is picked.",
        yes: "Add them",
        no: "Only this one",
      }));
    desk.add(field, isWanted ? withInsuranceFields(field, more, desk.items) : []);
  };
  return (
    <MenuButton
      icon="add"
      kind="subtle"
      entries={made.map((FieldType) => ({
        text: kindOf({ FieldType, Translations: [] }),
        onSelect: () => void add(FieldType),
      }))}
    >
      Add
    </MenuButton>
  );
}

/** How wide it is seen, in rem. A letter of the Windows app has 11.5 of its units. */
const widths = { wide: 200, tablet: 48, phone: 24.5 };
type Seen = keyof typeof widths;

/** Something else is asked, or elsewhere, than in the layout that is stored. */
const isOtherNow = ({ def, fields }: Whole, { items }: LayoutWork["draft"]): boolean =>
  isOther({ def, fields }, { def, items });

const moves: readonly { way: Way; text: string }[] = [
  { way: "up", text: "Up" },
  { way: "down", text: "Down" },
  { way: "beside", text: "Beside" },
  { way: "apart", text: "Apart" },
  { way: "pageUp", text: "Page before" },
  { way: "pageDown", text: "Next page" },
];

function Opened({ work }: { work: LayoutWork }) {
  const { base, draft, clashes, isUnsaved, isSaving, trouble } = work;
  const { def, items } = draft;
  const { may, missing } = useRights();
  const { history } = useRouter();
  const tell = useTell();
  const readOnly = !may("Setup");
  const desk = useDesk(work, readOnly);
  const kinds = useKinds();
  const only = desk.chosen.length === 1 ? desk.chosen[0] : undefined;
  const marks = marksOf(items);
  const [seen, setSeen] = useState<Seen>("wide");
  const [language, setLanguage] = useState("");
  const [isTrying, setTrying] = useState(false);
  const [isMinor, setMinor] = useState(false);
  const { lists } = useLists("Prefs");
  const inUse = languagesIn(items.map(({ field }) => field));
  const ofPractice = languagesOfPractice(lists ? prefOf(lists.Prefs, "LanguagesUsedByPatients") : "");
  /** Those of the practice, and behind them what the form has still. */
  const languages = [...ofPractice, ...inUse.filter((one) => !ofPractice.includes(one))];
  const nameIn = (code: string) => {
    const { missing: lacking } = countIn(items, code);
    const left = ofPractice.length > 0 && !ofPractice.includes(code) ? ", no longer used" : "";
    return `${languageName(code)}${left}${lacking.length > 0 ? ` (${lacking.length} missing)` : ""}`;
  };
  const unknown = items.filter(({ field }) => !isKnown(field)).length;
  const width = Math.min(widths[seen], Math.max(36, (def.MaxWidth || 450) / 11.5));

  const goTo = (key: string) => {
    desk.pick(key);
    // While one tries it, it stays so: a field that doesn't show now can be chosen all the same.
    setTimeout(() => {
      const field = document.getElementById(isTrying ? `trial-${key}` : `layout-${key}`);
      field?.scrollIntoView?.({ block: "center" });
      field?.focus({ preventScroll: true });
    });
  };
  const question = useAsk();
  const save = async () => {
    const gone = deletedIn(base, draft);
    // No server says how many have begun one.
    if (gone.length > 0) {
      const names = gone.slice(0, 5).map((field) => `“${titleOf({ key: "", field })}”`);
      const more = gone.length > 5 ? ` and ${gone.length - 5} more` : "";
      const isYes = await question({
        title: gone.length === 1 ? "Delete 1 question?" : `Delete ${gone.length} questions?`,
        text: `${names.join(", ")}${more}. ${goesWithAnswer}`,
        yes: "Save",
        isCareful: true,
      });
      if (!isYes) return;
    }
    if (await work.save()) tell({ kind: "done", text: "The eForm is saved." });
  };
  const [anew, setAnew] = useState<number | null>(null);
  // Once nothing waits here any more.
  useEffect(() => {
    if (anew) history.replace(addressOf(anew));
  }, [anew, history]);
  useKeys([
    { keys: "Ctrl+Z", does: "Undo", run: work.undo },
    { keys: "Ctrl+Y", does: "Redo", run: work.redo },
    { keys: "Ctrl+S", does: "Save the eForm", run: () => isUnsaved && !readOnly && !isSaving && void save() },
  ]);
  const needs = missing("Setup");
  const nobody = desk.keys.size === 0 ? { why: "Choose a field first." } : {};

  return (
    <div className={styles.whole}>
      <PageHead
        title={def.Description?.trim() || "(no description)"}
        actions={
          <>
            <Button icon="undo" {...(!work.canUndo && { why: "Nothing to undo." })} onPress={work.undo}>
              Undo
            </Button>
            <Button {...(!work.canRedo && { why: "Nothing to redo." })} onPress={work.redo}>
              Redo
            </Button>
            <Button
              kind="primary"
              busy={isSaving}
              {...(!isUnsaved && { why: "Nothing has changed." })}
              {...needs}
              onPress={() => void save()}
            >
              Save
            </Button>
          </>
        }
      >
        <Back />
      </PageHead>
      <div className={styles.bars}>
        {work.isGone && (
          <Bar
            kind="danger"
            actions={
              <Button busy={isSaving} {...needs} onPress={() => void work.makeAnew().then(setAnew)}>
                Save as a new eForm
              </Button>
            }
          >
            Someone else has deleted this eForm. What stands here isn't lost: it can be saved as a new one.
          </Bar>
        )}
        {work.isOld && !work.isGone && (
          <Bar kind="warning" actions={<Button onPress={() => void work.takeIn()}>Put both together</Button>}>
            Someone else has just changed this eForm.
          </Bar>
        )}
        {trouble && <Bar kind="warning">{trouble}</Bar>}
        {isUnsaved && isOtherNow(base, draft) && <Bar kind="info">{ofOthers}</Bar>}
        {clashes.length > 0 && <ClashesCard clashes={clashes} onSettle={work.settle} />}
      </div>
      <div className={styles.columns}>
        <div className={styles.main}>
          <Card title="Form" icon="forms">
            <div className={styles.desk}>
              <div className={styles.above}>
                <div className={styles.tools}>
                  <Segments<Seen>
                    label="As it is seen"
                    value={seen}
                    segments={[
                      { value: "wide", text: "Wide screen" },
                      { value: "tablet", text: "Tablet" },
                      { value: "phone", text: "Phone" },
                    ]}
                    onChange={setSeen}
                  />
                  {languages.length > 0 && (
                    <ChoiceField
                      label="Language"
                      value={language}
                      choices={[
                        { value: "", text: "Default" },
                        ...languages.map((value) => ({ value, text: nameIn(value) })),
                      ]}
                      onChange={setLanguage}
                    />
                  )}
                  <SwitchField label="Try it" checked={isTrying} onChange={setTrying} />
                  {isTrying && items.some(isForMinor) && (
                    <SwitchField label="The patient is a minor" checked={isMinor} onChange={setMinor} />
                  )}
                </div>
                {!isTrying && !readOnly && (
                  <div role="toolbar" aria-label="What is chosen" className={styles.tools}>
                    {moves.map(({ way, text }) => (
                      <Button key={way} kind="subtle" {...nobody} onPress={() => desk.move(way)}>
                        {text}
                      </Button>
                    ))}
                    <AddButton kinds={kinds} desk={desk} />
                    <Button kind="subtle" {...nobody} onPress={desk.pickPage}>
                      Choose page
                    </Button>
                    <Button kind="subtle" {...nobody} onPress={desk.copy}>
                      Copy
                    </Button>
                    <Button kind="subtle" {...nobody} onPress={desk.cut}>
                      Cut
                    </Button>
                    <Button
                      kind="subtle"
                      {...(!desk.hasCopies && { why: "Nothing is copied yet." })}
                      onPress={desk.paste}
                    >
                      Paste
                    </Button>
                    <Button kind="subtle" icon="delete" {...nobody} onPress={() => void desk.remove()}>
                      Delete
                    </Button>
                  </div>
                )}
                <p role="status" className={styles.told}>
                  {isTrying ? "What is typed here belongs to nobody, and is kept nowhere." : desk.told}
                </p>
              </div>
              {items.length === 0 ? (
                <p>This eForm has no fields yet.</p>
              ) : isTrying ? (
                <Trial desk={desk} language={language} width={width} isMinor={isMinor} />
              ) : (
                <Canvas desk={desk} language={language} width={width} marks={marks} />
              )}
            </div>
          </Card>
        </div>
        <div className={styles.side}>
          {work.fieldFaults.length > 0 && <ListCard title="To be mended" marks={work.fieldFaults} onGo={goTo} />}
          <ChosenCard desk={desk} marks={marks} onGo={goTo} />
          {only?.field.FieldType === "Label" && (
            <LabelCard key={only.key} work={work} item={only} kinds={kinds} readOnly={readOnly} />
          )}
          {only && isList(only.field) && <ListQuestion key={only.key} work={work} item={only} readOnly={readOnly} />}
          {only && isQuestion(only.field) && <QuestionCard work={work} item={only} kinds={kinds} readOnly={readOnly} />}
          {only && isKnown(only.field) && only.field.FieldType !== "PageBreak" && (
            <PlaceCard work={work} item={only} readOnly={readOnly} />
          )}
          {!readOnly && <ConditionCard work={work} chosen={desk.chosen} />}
          {language !== "" && (
            <TextsCard
              work={work}
              chosen={desk.chosen}
              language={language}
              kinds={kinds}
              readOnly={readOnly}
              onGo={goTo}
            />
          )}
          {marks.length > 0 && (
            <ListCard
              title="Look at these"
              about="It can be saved like this, but it can hardly be meant so."
              marks={marks}
              onGo={goTo}
            />
          )}
          <Properties work={work} readOnly={readOnly} />
          {unknown > 0 && (
            <p className={styles.quiet}>
              {`${unknown === 1 ? "1 field is" : `${unknown} fields are`} of a kind that this page doesn't know, and kept as ${unknown === 1 ? "it is" : "they are"}.`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
