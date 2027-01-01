// SPDX-License-Identifier: AGPL-3.0-or-later
// One layout (FormSheetDefEdit.cs): its paper, on which one works, and beside it what one sets of the chosen fields and of the layout itself.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../../app/address";
import { Link } from "../../../../app/Link";
import { isPrefOn, useLists } from "../../../../app/lists";
import { useTell } from "../../../../app/notice";
import { useRights } from "../../../../app/rights";
import { Bar } from "../../../../ui/Bar";
import { Button } from "../../../../ui/Button";
import { Card, PageHead } from "../../../../ui/Card";
import { useAsk } from "../../../../ui/Dialog";
import { Icon } from "../../../../ui/Icon";
import { useKeys } from "../../../../ui/keys";
import { Segments } from "../../../../ui/Segments";
import { Loading, Nothing, Unread } from "../../../../ui/States";
import { mayBeOnPhones, ofPublicHealth } from "../kinds";
import { Texts } from "../LayoutPanel";
import { usePreview } from "../preview";
import { type Def, isPaper, languageName, languagesOf, nameOf } from "../sheets";
import { useCopy } from "../useCopy";
import { Clashes } from "./Clashes";
import { isDashboard, offeredOnDashboard } from "./dashboard";
import { type Draft, draftOf, type Whole } from "./draft";
import styles from "./Editor.module.css";
import { FieldCard } from "./FieldCard";
import { FieldList } from "./FieldList";
import { unsigned } from "./forms";
import { LanguageCard, LanguageChoice } from "./Languages";
import { aroundBarcode, lyingOn } from "./lying";
import { addressOf } from "./NewLayout";
import { type BuiltIn, useBuiltInOf, useOffered } from "./offered";
import { lacksPlaces, withPlaces } from "./onPhone";
import { Paper } from "./Paper";
import { Phone } from "./Phone";
import { Properties } from "./Properties";
import {
  calledOf,
  type FieldFault,
  hasOtherFields,
  hiddenByPractice,
  isFieldKnown,
  isNewRevision,
  takenOutText,
} from "./rules";
import { allForPatient } from "./signers";
import { Tools } from "./Tools";
import { useDesk } from "./useDesk";
import { type LayoutWork, useLayout } from "./useLayout";

const list = "/setup/forms";
/** On phones each entry has its place. What is new gets one with the save, at the end, where the list shows it. */
const withAllPlaces = (draft: Draft): Draft =>
  mayBeOnPhones(draft.def) && draft.def.HasMobileLayout
    ? ["", ...languagesOf(draft.items.map(({ field }) => field))].reduce(
        (now, language) => (lacksPlaces(now, language) ? withPlaces(now, language) : now),
        draft,
      )
    : draft;
const noSignatureText = "This treatment plan can't be signed: it has no signature box";
const Back = () => (
  <Link to={list} className={styles.back}>
    <Icon name="left" />
    All layouts
  </Link>
);

export function SheetEditor({ number }: { number: number }) {
  const { work, error, retry } = useLayout(number);
  if (work) return <Opened work={work} />;
  return (
    <div className={styles.page}>
      <PageHead title="Layout">
        <Back />
      </PageHead>
      {error ? <Unread onRetry={retry}>This layout couldn't be read.</Unread> : <Loading />}
    </div>
  );
}

const nothing = () => {};
/** To look at, and to copy. */
const lookedAt = (base: Whole): LayoutWork => ({
  base,
  draft: draftOf(base),
  faults: {},
  fieldFaults: [],
  clashes: [],
  isUnsaved: false,
  isSaving: false,
  isOld: false,
  isGone: false,
  trouble: "",
  canUndo: false,
  canRedo: false,
  change: nothing,
  undo: nothing,
  redo: nothing,
  settle: nothing,
  takeIn: async () => {},
  save: async () => false,
  makeAnew: async () => null,
});
/** One that comes with the program, as the address names it. */
export function BuiltInLayout() {
  const [{ kind, name }] = useAddress();
  const { one, why } = useBuiltInOf(kind, name);
  const work = useMemo(
    () => one?.SheetDef && one.Fields && lookedAt({ SheetDef: one.SheetDef, Fields: [...one.Fields] }),
    [one],
  );
  if (one && work) return <Opened work={work} builtIn={one} />;
  return (
    <div className={styles.page}>
      <PageHead title="Built-in layout">
        <Back />
      </PageHead>
      <Nothing>{why ?? "It is still read."}</Nothing>
    </div>
  );
}

function Opened({ work, builtIn }: { work: LayoutWork; builtIn?: BuiltIn }) {
  const { base, draft, clashes, isUnsaved, isSaving, trouble } = work;
  const { def, items } = draft;
  const { may, missing } = useRights();
  const { history } = useRouter();
  const tell = useTell();
  const preview = usePreview();
  const [language, setLanguage] = useState("");
  const fields = useMemo(() => items.map(({ field }) => field), [items]);
  const languages = languagesOf(fields);
  const unknown = fields.filter(({ FieldType }) => !isFieldKnown(FieldType)).length;
  const isOfChart = base.SheetDef.SheetType === "ChartModule";
  /** It stands on the screen, and is no paper. */
  const isOnScreen = isDashboard(def);
  const readOnly = !may("Setup") || isOfChart || builtIn !== undefined;
  const copying = useCopy();
  const [view, setView] = useState<"paper" | "phone">("paper");
  const isPhone = view === "phone" && mayBeOnPhones(def);
  const desk = useDesk(work, language, readOnly, isPhone);
  const given = useOffered(base.SheetDef.SheetType);
  const offered = useMemo(() => (isOnScreen ? offeredOnDashboard(given) : given), [isOnScreen, given]);
  const allSigned = useMemo(() => allForPatient(draft), [draft]);
  const lying = useMemo(() => lyingOn(def, items, base), [def, items, base]);
  const lyingKeys = useMemo(() => new Set(lying.flat().map(({ key }) => key)), [lying]);
  // A treatment plan that nobody can sign is no fault, so it is said and not refused; only to whoever has changed its fields.
  const noSignature = isUnsaved && hasOtherFields(draft, base) ? unsigned(draft) : [];
  const notes: readonly FieldFault[] = [
    ...lying.map(([one, other]) => ({
      key: one.key,
      text: `${calledOf(one.field)} and ${calledOf(other.field)} lie on each other${isOnScreen ? "" : ", and print on each other"}.`,
    })),
    ...allSigned.map((key) => ({
      key,
      text: "Two or more signature boxes, and none is the practice's: the patient will be asked to sign all of them.",
    })),
    ...noSignature.map((one) => ({ key: "", text: `${noSignatureText}${one ? ` (${languageName(one)})` : ""}.` })),
  ];
  const goTo = (key: string) => {
    const field = items.find((one) => one.key === key)?.field;
    setLanguage(field?.Language ?? "");
    desk.show([field?.FieldType]);
    desk.choose(new Set([key]));
  };
  const now: Whole = useMemo(() => ({ SheetDef: def, Fields: fields }), [def, fields]);

  const ask = useAsk();
  const isHealthHidden = isPrefOn(useLists("Prefs").lists?.Prefs ?? [], "EasyHidePublicHealth");
  const hasAsked = useRef(false);
  /** About these fields on the barcode one has said yes. */
  const hasAskedOfBarcode = useRef("");
  /** Said once, as the next saves of the same layout don't change it. */
  const hasTold = useRef(false);
  const save = async () => {
    const out = hiddenByPractice(draft, offered.kind?.HiddenWithPublicHealth ?? ofPublicHealth, isHealthHidden);
    const text = out.length > 0 ? takenOutText(out) : "";
    // Named once before it happens; afterwards it is said with the save.
    if (out.length > 0 && !hasAsked.current) {
      const more = `${text} Undo brings them back, as long as this page is open.`;
      if (!(await ask({ title: "Save without them?", text: more, yes: "Save" }))) return;
      hasAsked.current = true;
    }
    const near = isUnsaved ? aroundBarcode(draft) : [];
    const names = near.map(({ key }) => key).join();
    if (near.length > 0 && names !== hasAskedOfBarcode.current) {
      const more = `An envelope inserter may not read it unless the place around it is clear. On it: ${near.map(({ field }) => calledOf(field)).join(", ")}.`;
      if (!(await ask({ title: "Save with something on the inserter's barcode?", text: more, yes: "Save" }))) return;
      hasAskedOfBarcode.current = names;
    }
    const unsignable = noSignature.length > 0 && !hasTold.current ? `${noSignatureText}.` : "";
    if (
      !(await work.save(
        out.map(({ key }) => key),
        withAllPlaces,
      ))
    )
      return;
    if (unsignable) hasTold.current = true;
    tell({
      kind: unsignable ? "warning" : "done",
      text: ["The layout is saved.", text, unsignable].filter(Boolean).join(" "),
    });
  };
  const [anew, setAnew] = useState<number | null>(null);
  // Once nothing waits here any more.
  useEffect(() => {
    if (anew) history.replace(addressOf(anew));
  }, [anew, history]);
  useKeys([
    { keys: "Ctrl+Z", does: "Undo", run: work.undo },
    { keys: "Ctrl+Y", does: "Redo", run: work.redo },
    { keys: "Ctrl+S", does: "Save the layout", run: () => isUnsaved && !readOnly && !isSaving && void save() },
  ]);

  return (
    <div className={styles.page}>
      <PageHead
        title={nameOf({ Description: def.Description ?? "" })}
        actions={
          builtIn ? (
            <Button
              kind="primary"
              busy={copying.isCopying}
              {...missing("Setup")}
              onPress={() => void copying.copyBuiltIn(builtIn)}
            >
              Copy this layout
            </Button>
          ) : (
            <>
              <Button icon="undo" {...(!work.canUndo && { why: "Nothing to undo." })} onPress={work.undo}>
                Undo
              </Button>
              <Button {...(!work.canRedo && { why: "Nothing to redo." })} onPress={work.redo}>
                Redo
              </Button>
              <Button
                {...(isUnsaved
                  ? { why: "The preview shows what is saved. Save first." }
                  : preview.blockedOf(base.SheetDef as Def))}
                onPress={() => preview.show(base.SheetDef as Def, language)}
              >
                Preview
              </Button>
              <Button
                kind="primary"
                busy={isSaving}
                {...(!isUnsaved && { why: "Nothing has changed." })}
                {...missing("Setup")}
                onPress={() => void save()}
              >
                Save
              </Button>
            </>
          )
        }
      >
        <Back />
      </PageHead>
      <div className={styles.bars}>
        {builtIn && (
          <Bar kind="info">It comes with the program and never changes. To have one of your own, copy it.</Bar>
        )}
        {work.isGone && (
          <Bar
            kind="danger"
            actions={
              <Button busy={isSaving} {...missing("Setup")} onPress={() => void work.makeAnew().then(setAnew)}>
                Save as a new layout
              </Button>
            }
          >
            Someone else has deleted this layout. What stands here isn't lost: it can be saved as a new one.
          </Bar>
        )}
        {work.isOld && !work.isGone && (
          <Bar kind="warning" actions={<Button onPress={() => void work.takeIn()}>Put both together</Button>}>
            Someone else has just changed this layout.
          </Bar>
        )}
        {trouble && <Bar kind="warning">{trouble}</Bar>}
        {isUnsaved && mayBeOnPhones(def) && isNewRevision(draft, base) && (
          <Bar kind="info">
            Fields have come or gone, or fixed words have changed. Patients who fill this form themselves can be asked
            to fill a new one, by the setting of that form.
          </Bar>
        )}
        {isOfChart && !builtIn && (
          <Bar kind="info">This layout arranges the Chart of the Windows app, and is changed there.</Bar>
        )}
      </div>
      {clashes.length > 0 && (
        <div className={styles.bars}>
          <Clashes clashes={clashes} onSettle={work.settle} />
        </div>
      )}
      <div className={styles.columns}>
        <div className={styles.main}>
          <Card
            title={isPhone ? "On a phone" : isOnScreen ? "Beside a patient" : "Paper"}
            icon="forms"
            actions={
              !isOnScreen && (
                <LanguageChoice
                  work={desk}
                  draft={draft}
                  language={language}
                  languages={languages}
                  readOnly={readOnly}
                  onLanguage={setLanguage}
                />
              )
            }
          >
            {mayBeOnPhones(def) && (
              <div className={styles.tools}>
                <Segments
                  label="What one works on"
                  value={view}
                  segments={[
                    { value: "paper", text: "Paper" },
                    { value: "phone", text: "Phone" },
                  ]}
                  onChange={setView}
                />
              </div>
            )}
            {isPhone ? (
              <div className={styles.desk}>
                <Phone work={desk} draft={draft} language={language} readOnly={readOnly} />
              </div>
            ) : (
              <div className={styles.desk}>
                <Tools
                  draft={draft}
                  language={language}
                  work={desk}
                  offered={offered}
                  hasLanguages={languages.length > 0 && language === ""}
                  isHealthHidden={isHealthHidden}
                  readOnly={readOnly}
                />
                <Paper
                  ref={desk.paper}
                  draft={draft}
                  shown={desk.shown}
                  chosen={desk.keys}
                  readOnly={readOnly}
                  grid={desk.grid}
                  isPlacing={desk.isPlacing !== null}
                  kind={offered.kind}
                  grown={desk.grown}
                  lying={lyingKeys}
                  mates={desk.mates}
                  isCounting={desk.counting !== null}
                  onCount={desk.count}
                  onChoose={desk.choose}
                  onMove={desk.move}
                  onSize={desk.size}
                  onPlace={desk.place}
                  onStamp={desk.hasCopies && !readOnly ? desk.stamp : undefined}
                  onKey={desk.onKey}
                />
              </div>
            )}
          </Card>
        </div>
        <div className={styles.side}>
          {work.fieldFaults.length > 0 && <FieldFaults faults={work.fieldFaults} onGo={goTo} />}
          <FieldCard work={desk} draft={draft} offered={offered} readOnly={readOnly} />
          <LanguageCard work={desk} draft={draft} language={language} readOnly={readOnly} />
          {!readOnly && <ToRead lines={notes} onGo={goTo} />}
          <Card title="Fields" icon="columns">
            <FieldList work={desk} />
            <p className={styles.quiet}>
              {`${fields.length} ${fields.length === 1 ? "field" : "fields"} in all languages.`}
              {unknown > 0 &&
                ` ${unknown} of them ${unknown === 1 ? "is" : "are"} of a kind that this page doesn't know, and kept as ${unknown === 1 ? "it is" : "they are"}.`}
            </p>
            {isPaper(def.SheetType ?? "None") && <Texts whole={now} />}
          </Card>
          <Properties work={work} readOnly={readOnly} />
        </div>
      </div>
    </div>
  );
}

/** All that is wrong at once, and the way to each. */
const FieldFaults = ({ faults, onGo }: { faults: readonly FieldFault[]; onGo: (key: string) => void }) => (
  <Card title="To be mended" icon="alert">
    <ul className={styles.faults}>
      {faults.map(({ key, text }) => (
        <li key={`${key} ${text}`}>{key ? <GoTo text={text} onPress={() => onGo(key)} /> : text}</li>
      ))}
    </ul>
  </Card>
);
const GoTo = ({ text, onPress }: { text: string; onPress: () => void }) => (
  <Button kind="link" onPress={onPress}>
    {text}
  </Button>
);

const most = 6;
/** What one may want, and should know before one saves. It holds nothing up. */
function ToRead({ lines, onGo }: { lines: readonly FieldFault[]; onGo: (key: string) => void }) {
  if (lines.length === 0) return null;
  return (
    <Card title="To look at" icon="info">
      <ul className={styles.faults}>
        {lines.slice(0, most).map(({ key, text }) => (
          <li key={`${key} ${text}`}>{key ? <GoTo text={text} onPress={() => onGo(key)} /> : text}</li>
        ))}
      </ul>
      <p className={styles.quiet}>
        {`${lines.length > most ? `And ${lines.length - most} more. ` : ""}It can be saved so.`}
      </p>
    </Card>
  );
}
