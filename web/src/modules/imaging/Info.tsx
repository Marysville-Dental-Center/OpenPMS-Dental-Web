// SPDX-License-Identifier: AGPL-3.0-or-later
// The details of an image or a mount in a panel beside it (docs/pages/image-info.md). After the Windows app's FrmDocInfo.xaml.cs, FrmMountEdit.xaml.cs
// and FormToothPicker.cs.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { type Answer, ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { type Lists as PracticeLists, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { isInDoubt, type Screen, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { ColorField } from "../../ui/ColorField";
import { fromArgb } from "../../ui/colors";
import { DateField } from "../../ui/DateField";
import { shortDate, useToday } from "../../ui/dates";
import { CheckField, ChoiceField, type FieldProps, Fields, NoteField, TextField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Failed, Loading } from "../../ui/States";
import { dayOf, listsOf } from "./categories";
import {
  CLEAR,
  changed,
  type ImageInfo,
  imageInfo,
  imageSaves,
  isClear,
  isLater,
  laterFault,
  type MountInfo,
  mountInfo,
  readSeconds,
  secondsText,
  storedWhen,
  toArgb,
  whenOf,
  whenWords,
} from "./changes/info";
import { toDescribe, toEditMount } from "./changes/rights";
import { listOf, viewOf } from "./changes/shown";
import styles from "./Info.module.css";
import { sizeWords } from "./Item";
import { editLayout } from "./layout-edit/wanted";
import { madeWords, renderingWords, turnedWords } from "./pair";
import { ToothPicker } from "./ToothPicker";
import { numberingOf, teethWords } from "./teeth";
import { type Beside, useIsShown } from "./useBeside";
import type { IsNew } from "./useNew";

export type Described = { docNum: number } | { mountNum: number };

/** `openInfo({ docNum }, "teeth")`: with the keyboard at the teeth. `over`: another panel, which comes back after the details. */
export function useInfo(
  patNum: number,
): (what: Described, part?: "teeth" | IsNew | { over: Beside }) => Promise<boolean> {
  const { open } = useSidePanel();
  return useCallback(
    (what, part) => {
      const isImage = "docNum" in what;
      const isNew = typeof part === "object" && "is" in part ? part : undefined;
      const over = typeof part === "object" && "over" in part ? part.over : undefined;
      const name = `details of ${isImage ? `document ${what.docNum}` : `mount ${what.mountNum}`} ${part === "teeth" ? part : ""}`;
      const panel = isImage ? (
        <ImagePanel
          patNum={patNum}
          docNum={what.docNum}
          isAtTeeth={part === "teeth"}
          isNew={isNew}
          over={over ?? isNew}
        />
      ) : (
        <MountPanel patNum={patNum} mountNum={what.mountNum} />
      );
      return open(panel, { name, ...(over && { comesBack: true, keepsPage: true }) });
    },
    [open, patNum],
  );
}

type Lists = PracticeLists<"Defs" | "Prefs" | "UserOdPrefs" | "Providers">;

function ImagePanel({
  patNum,
  docNum,
  isAtTeeth,
  isNew,
  over,
}: {
  patNum: number;
  docNum: number;
  isAtTeeth: boolean;
  isNew: IsNew | undefined;
  /** What isn't done yet while the details are open: this new one, or the files that were brought in with it. */
  over: Beside | undefined;
}) {
  useIsShown(over);
  const view = useApi("getDocumentView", { Path: { DocNum: docNum } }, { shown: { PatNums: [patNum] } });
  const practice = useLists("Defs", "Prefs", "UserOdPrefs", "Providers");
  const shown = view.data?.data;
  const place = shown?.Place;
  // The teeth of its slot.
  const mount = useApi(
    "getMountView",
    { Path: { MountNum: place?.MountNum ?? 0 } },
    { shown: { PatNums: [patNum] }, isOn: Boolean(place) },
  );
  const error = view.error ?? practice.error ?? (place ? mount.error : null);
  if (!shown || shown.Document.PatNum !== patNum || !practice.lists || (place && !mount.data) || isRefused(error))
    return <Waiting title="Item Info" error={error} isElse={shown !== undefined && shown.Document.PatNum !== patNum} />;
  const slot = mount.data?.data.Items.find((item) => place && item.MountItemNum === place.MountItemNum);
  return (
    <OfImage
      view={shown}
      lists={practice.lists}
      ofSlot={place && (slot?.ItemOrder ?? 0) > 0 ? (slot?.ToothNumbers ?? "") : undefined}
      isAtTeeth={isAtTeeth}
      isNew={isNew}
      over={over}
    />
  );
}

function MountPanel({ patNum, mountNum }: { patNum: number; mountNum: number }) {
  const view = useApi("getMountView", { Path: { MountNum: mountNum } }, { shown: { PatNums: [patNum] } });
  const practice = useLists("Defs", "Prefs", "UserOdPrefs", "Providers");
  const shown = view.data?.data;
  const error = view.error ?? practice.error;
  if (!shown || shown.Mount.PatNum !== patNum || !practice.lists || isRefused(error))
    return (
      <Waiting title="Mount Information" error={error} isElse={shown !== undefined && shown.Mount.PatNum !== patNum} />
    );
  return <OfMount view={shown} lists={practice.lists} />;
}

/** Then what was read before must not stay on the screen either. */
const isRefused = (error: unknown) => error instanceof ApiError && error.status < 500;

function Waiting({ title, error, isElse }: { title: string; error: unknown; isElse: boolean }) {
  const { close } = useSidePanel();
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title={title} onClose={close}>
      {isElse ? (
        <Failed title="This isn't this patient's">
          <p>It was moved to another patient meanwhile.</p>
        </Failed>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

// ---- What is typed, and what is stored meanwhile ---------------------------------------------------------------------------------------

/** What is typed stays when a colleague saves something else, and what they changed in the same field is said beside it. */
function useDraft<Info extends object>(stored: Info) {
  const [draft, setDraft] = useState<Partial<Info>>({});
  /** As each field was stored when somebody began to change it. */
  const [before, setBefore] = useState<Partial<Info>>({});
  const set = (more: Partial<Info>) => {
    const was = Object.fromEntries(Object.keys(more).map((name) => [name, stored[name as keyof Info]]));
    setBefore((old) => ({ ...was, ...old }) as Partial<Info>);
    setDraft((old) => ({ ...old, ...more }));
  };
  const forget = () => {
    setDraft({});
    setBefore({});
  };
  /** "Stored now: ...", for the hint of a field. */
  const now = (name: keyof Info, words: (value: Info) => string): string | undefined =>
    name in before && before[name] !== stored[name] && draft[name] !== stored[name]
      ? `Changed by someone else. Stored now: ${words(stored) || "nothing"}`
      : undefined;
  return {
    draft,
    set,
    forget,
    now,
    values: { ...stored, ...draft },
    isUnsaved: Object.keys(changed(stored, draft)).length > 0,
  };
}

/** What both panels do with a save. */
function useSending() {
  const memory = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const trouble = error ? troubleOf(error) : null;
  const isOld = error instanceof ApiError && error.status === 412;
  return {
    clear: () => setError(null),
    refused: (next: unknown, view: Screen) => {
      setError(next);
      // What is stored then shows beside what was typed.
      void memory.invalidateQueries({ queryKey: [view.name, view.inputs], exact: true });
      return false;
    },
    message: trouble && (
      <Bar kind="danger">
        <strong>{trouble.title}.</strong>{" "}
        {isOld ? "What you typed is still here. Look at what is stored now, then save again." : trouble.text}
      </Bar>
    ),
  };
}

// ---- An image --------------------------------------------------------------------------------------------------------------------------

const kinds = (["Document", "Radiograph", "Photo", "File", "Attachment"] as const).map((value) => ({
  value,
  text: value,
}));

function OfImage({
  view,
  lists,
  ofSlot,
  isAtTeeth,
  isNew,
  over,
}: {
  view: Schemas["DocumentView"];
  lists: Lists;
  ofSlot: string | undefined;
  isAtTeeth: boolean;
  isNew: IsNew | undefined;
  over: Beside | undefined;
}) {
  const { Document: document, Place } = view;
  const { DocNum = 0, PatNum } = document;
  const patNum = PatNum ?? 0;
  const { close } = useSidePanel();
  const { missing } = useRights();
  const today = useToday();
  const tell = useTell();
  const memory = useQueryClient();
  const openInfo = useInfo(patNum);
  const openPanel = useOpenPanel();
  const stored = imageInfo(document);
  const { draft, set, forget, now, values, isUnsaved } = useDraft(stored);
  const [faults, setFaults] = useState<{ when?: string | null; teeth?: string | null }>({});
  const [isTried, setTried] = useState(false);
  const [isForSlot, setForSlot] = useState(false);
  const { save, isSaving } = useSave("updateDocument");
  const [isKept, setKept] = useState(!isNew || isNew.is === "kept");
  const keepIt = () => {
    isNew?.keep();
    setKept(true);
  };
  const { refused, clear, message } = useSending();
  const isChanged = isUnsaved || isForSlot || Boolean(faults.when || faults.teeth);
  useUnsaved(isChanged);

  // The details of something new belong to making it.
  const why = isNew ? undefined : blockedText(toDescribe(missing, document, today));
  const readOnly = why !== undefined;
  const { toothNumbers, hasTeeth } = listsOf(lists);
  const numbering = numberingOf(toothNumbers);
  const later = laterWhy("image", stored, values, missing);

  const teeth = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isAtTeeth) teeth.current?.querySelector<HTMLElement>("[data-tooth][tabindex='0']")?.focus();
  }, [isAtTeeth]);

  const onSave = async (): Promise<boolean> => {
    setTried(true);
    if (faults.when || faults.teeth || later) return false;
    clear();
    const own = viewOf({ patNum, docNum: DocNum });
    const mount = Place ? [viewOf({ patNum, mountNum: Place.MountNum })] : [];
    let etag: string | undefined = view.ETag;
    for (const Body of imageSaves(stored, draft, isForSlot)) {
      if (isNew?.is === "new") isNew.is = "saving";
      const saved = await save({ Path: { DocNum }, Body }, { etag, screens: [own, ...mount, listOf(patNum)] });
      if (!saved.ok) {
        if (isNew?.is === "saving") isNew.is = isInDoubt(saved.error) ? "doubt" : "new";
        return refused(saved.error, own);
      }
      keepIt();
      type View = Answer<Schemas["DocumentView"]>;
      etag = saved.etag ?? memory.getQueryData<View>([own.name, own.inputs])?.data.ETag;
    }
    forget();
    setForSlot(false);
    if (isChanged || !isKept) tell({ kind: "done", text: "Saved" });
    keepIt();
    return true;
  };
  /** Closes it; something new that nobody saved goes with it. One that can't be taken back stays, and the next time the panel closes. */
  const leave = async () => {
    if (isNew?.is === "taken") return;
    if (isNew?.is === "new") {
      const failed = await isNew.takeBack();
      if (failed) {
        setKept(true);
        return void refused(failed.error, viewOf({ patNum, docNum: DocNum }));
      }
    }
    // One whose save is on its way, or in doubt, stays, and that is said.
    else isNew?.leave();
    close();
  };
  const openTrail = () =>
    openPanel(
      "audit",
      { Kind: "Document", Key: DocNum, about: whenWords(stored.DateCreated) },
      { comesBack: true, keepsPage: over !== undefined },
    );

  const slot = Place && (Place.ItemOrder > 0 ? `Slot ${Place.ItemOrder}` : "Unmounted image");
  return (
    <Panel
      title="Item Info"
      about={
        Place ? (
          <>
            {slot} of {Place.Description || "its mount"}. These details are of this one image.{" "}
            <Button kind="link" onPress={() => openInfo({ mountNum: Place.MountNum })}>
              Mount Information
            </Button>
          </>
        ) : (
          [whenWords(stored.DateCreated), stored.Description].filter(Boolean).join(": ")
        )
      }
      onClose={() => void leave()}
      isUnsaved={isChanged}
      isSaving={isSaving}
      message={
        message ??
        (why ? (
          <Bar kind="info">To read only. {why}</Bar>
        ) : (
          !isKept && (
            <Bar kind="info">{`This ${isNew?.word} is new. Save keeps it. Cancel takes it back, and so does leaving without saving.`}</Bar>
          )
        ))
      }
      buttons={<Button onPress={() => void openTrail()}>Audit Trail</Button>}
      {...(!readOnly && { onSave })}
    >
      <Fields>
        {!Place && (
          <Category
            lists={lists}
            value={values.DocCategory}
            hint={now("DocCategory", ({ DocCategory }) => categoryName(lists, DocCategory))}
            readOnly={readOnly}
            onChange={(DocCategory) => set({ DocCategory })}
          />
        )}
        <ChoiceField
          label="Type"
          value={values.ImgType}
          hint={now("ImgType", ({ ImgType }) => ImgType)}
          choices={kinds}
          readOnly={readOnly}
          onChange={(ImgType) => set({ ImgType })}
        />
      </Fields>
      <When
        value={values.DateCreated}
        stored={stored.DateCreated}
        fault={later}
        isTried={isTried}
        hint={now("DateCreated", ({ DateCreated }) => whenWords(DateCreated))}
        readOnly={readOnly}
        onChange={(DateCreated) => {
          set({ DateCreated });
          setFaults((old) => ({ ...old, when: null }));
        }}
        onFault={(when) => setFaults((old) => ({ ...old, when }))}
      />
      <Provider
        lists={lists}
        value={values.ProvNum}
        hint={now("ProvNum", ({ ProvNum }) => providerName(lists, ProvNum))}
        readOnly={readOnly}
        onChange={(ProvNum) => set({ ProvNum })}
      />
      <TextField
        label="Description"
        value={values.Description}
        hint={now("Description", ({ Description }) => Description)}
        maxLength={255}
        readOnly={readOnly}
        onChange={(Description) => set({ Description })}
      />
      {hasTeeth && (
        <div ref={teeth}>
          <Section title="Teeth">
            <ToothPicker
              value={values.ToothNumbers}
              numbering={numbering}
              ofSlot={ofSlot}
              hint={now("ToothNumbers", ({ ToothNumbers }) => teethWords(ToothNumbers, toothNumbers))}
              readOnly={readOnly}
              onChange={(ToothNumbers, fault) => {
                set({ ToothNumbers });
                setFaults((old) => ({ ...old, teeth: fault }));
              }}
            />
            {ofSlot !== undefined && (
              <CheckField
                label="Also change this slot's teeth in this mount (the underlined teeth)"
                checked={isForSlot}
                readOnly={readOnly}
                onChange={setForSlot}
              />
            )}
          </Section>
        </div>
      )}
      <CheckField
        label="Print Heading"
        checked={values.PrintHeading}
        readOnly={readOnly}
        onChange={(PrintHeading) => set({ PrintHeading })}
      />
      <p className={styles.file}>Radiographs and tooth charts have this set by default.</p>
      <OtherOfPair view={view} lists={lists} />
      <p className={styles.file}>
        {[`DocNum ${DocNum}`, document.FileName, view.FileSize !== undefined && sizeWords(view.FileSize)]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </Panel>
  );
}

/** FrmDocInfo.xaml.cs, ShowPair. */
function OtherOfPair({
  view: { Document, Pair, IsPairOfAnotherPatient },
  lists,
}: {
  view: Schemas["DocumentView"];
  lists: Lists;
}) {
  const router = useRouter();
  const isOn = Boolean(Pair && !Pair.IsGone);
  const shown = { PatNums: [Document.PatNum ?? 0] };
  const view = useApi("getDocumentView", { Path: { DocNum: Pair?.DocNum ?? 0 } }, { shown, isOn }).data?.data;
  const pairs = useApi("listDocumentPairs", { Query: { DocNums: [Document.DocNum ?? 0] } }, { shown, isOn });
  if (IsPairOfAnotherPatient) return <p>The other image of its pair belongs to another patient.</p>;
  if (!Pair) return null;
  const isOriginal = Pair.Is === "Original";
  const name = isOriginal ? "16-bit original" : "display image";
  if (Pair.IsGone) return <p>Its {name} isn't there any more.</p>;
  const made = pairs.data?.data.Items[0];
  const where = !view
    ? `It has a ${name}.`
    : isOriginal
      ? `16-bit original: ${[categoryName(lists, view.Document.DocCategory ?? null), shortDate(dayOf(view.Document))].filter(Boolean).join(", ")}.`
      : `Display image in ${placeWords(view, lists)}.`;
  return (
    <>
      <p>
        {[where, made && isOriginal && `${madeWords(made)}.`, made && turnedWords(made)].filter(Boolean).join(" ")}{" "}
        <Button kind="link" onPress={() => router.history.push(`/images/${Pair.DocNum}`)}>
          {`Open the ${name}`}
        </Button>
      </p>
      {made && <p className={styles.file}>Rendering: {renderingWords(made)}</p>}
    </>
  );
}

const placeWords = ({ Place, Document }: Schemas["DocumentView"], lists: Lists): string =>
  Place
    ? `"${Place.Description}", ${Place.ItemOrder > 0 ? `slot ${Place.ItemOrder}` : "unmounted"}`
    : categoryName(lists, Document.DocCategory ?? null);

// ---- A mount ---------------------------------------------------------------------------------------------------------------------------

function OfMount({ view, lists }: { view: Schemas["MountView"]; lists: Lists }) {
  const { Mount: mount, Documents, ETag } = view;
  const { MountNum = 0, PatNum } = mount;
  const patNum = PatNum ?? 0;
  const { close, mayLeave } = useSidePanel();
  const { missing } = useRights();
  const tell = useTell();
  const stored = mountInfo(mount);
  const { draft, set, forget, now, values, isUnsaved } = useDraft<MountInfo>(stored);
  const [fault, setFault] = useState<string | null>(null);
  const [isTried, setTried] = useState(false);
  const { save, isSaving } = useSave("updateMount");
  const { refused, clear, message } = useSending();
  const isChanged = isUnsaved || fault !== null;
  useUnsaved(isChanged);

  const documents = Documents.map(({ Document }) => Document);
  const why = blockedText(toEditMount(missing, mount, documents));
  const readOnly = why !== undefined;
  const later = laterWhy("mount", stored, values, missing);
  const onSave = async (): Promise<boolean> => {
    setTried(true);
    if (fault || later) return false;
    clear();
    const body = changed(stored, draft);
    if (Object.keys(body).length === 0) return true;
    const own = viewOf({ patNum, mountNum: MountNum });
    const saved = await save(
      { Path: { MountNum }, Body: { ...body, Reason: "MountInfo" } },
      { etag: ETag, screens: [own, listOf(patNum)] },
    );
    if (!saved.ok) return refused(saved.error, own);
    forget();
    tell({ kind: "done", text: "Saved" });
    return true;
  };
  /** In place of the mount on the page. What was typed here is asked about first. */
  const toLayout = async () => {
    if (!(await mayLeave())) return;
    close();
    editLayout({ mountNum: MountNum });
  };
  const colorOf = (argb: number) => fromArgb(argb) ?? "#000000";
  const clearBack = isClear(values.ColorTextBack);
  return (
    <Panel
      title="Mount Information"
      about="The individual images on the mount have details of their own."
      onClose={close}
      isUnsaved={isChanged}
      isSaving={isSaving}
      message={message ?? (why && <Bar kind="info">To read only. {why}</Bar>)}
      buttons={
        <Button {...toEditMount(missing, mount, documents)} onPress={() => void toLayout()}>
          Edit Layout
        </Button>
      }
      {...(!readOnly && { onSave })}
    >
      <Fields>
        <Category
          lists={lists}
          value={values.DocCategory}
          hint={now("DocCategory", ({ DocCategory }) => categoryName(lists, DocCategory))}
          readOnly={readOnly}
          onChange={(DocCategory) => set({ DocCategory })}
        />
        <Provider
          lists={lists}
          value={values.ProvNum}
          hint={now("ProvNum", ({ ProvNum }) => providerName(lists, ProvNum))}
          readOnly={readOnly}
          onChange={(ProvNum) => set({ ProvNum })}
        />
      </Fields>
      <When
        value={values.DateCreated}
        stored={stored.DateCreated}
        fault={later}
        isTried={isTried}
        hint={now("DateCreated", ({ DateCreated }) => whenWords(DateCreated))}
        readOnly={readOnly}
        onChange={(DateCreated) => {
          set({ DateCreated });
          setFault(null);
        }}
        onFault={setFault}
      />
      <TextField
        label="Description"
        value={values.Description}
        hint={now("Description", ({ Description }) => Description)}
        maxLength={255}
        readOnly={readOnly}
        onChange={(Description) => set({ Description })}
      />
      <NoteField
        label="Note"
        rows={4}
        value={values.Note}
        hint={now("Note", ({ Note }) => Note)}
        readOnly={readOnly}
        onChange={(Note) => set({ Note })}
      />
      <Section title="Colors">
        <p className={styles.file}>
          New drawings begin with these colors, and only here can the color of a text in the mount be changed.
        </p>
        <Fields>
          <ColorField
            label="Background"
            value={colorOf(values.ColorBack)}
            readOnly={readOnly}
            onChange={(color) => set({ ColorBack: toArgb(color) })}
          />
          <ColorField
            label="Texts and drawings"
            value={colorOf(values.ColorFore)}
            readOnly={readOnly}
            onChange={(color) => set({ ColorFore: toArgb(color) })}
          />
          {!clearBack && (
            <ColorField
              label="Background of texts"
              value={colorOf(values.ColorTextBack)}
              readOnly={readOnly}
              onChange={(color) => set({ ColorTextBack: toArgb(color) })}
            />
          )}
        </Fields>
        <CheckField
          label="No background behind texts"
          checked={clearBack}
          readOnly={readOnly}
          onChange={(isOn) => set({ ColorTextBack: isOn ? CLEAR : toArgb(colorOf(values.ColorBack)) })}
        />
      </Section>
      <Section title="Taking X-rays">
        <CheckField
          label="Flip on Acquire"
          checked={values.FlipOnAcquire}
          readOnly={readOnly}
          onChange={(FlipOnAcquire) => set({ FlipOnAcquire })}
        />
        <CheckField
          label="Adj Mode After Series"
          checked={values.AdjModeAfterSeries}
          readOnly={readOnly}
          onChange={(AdjModeAfterSeries) => set({ AdjModeAfterSeries })}
        />
      </Section>
    </Panel>
  );
}

// ---- Fields ----------------------------------------------------------------------------------------------------------------------------

function laterWhy(
  what: "image" | "mount",
  stored: Pick<ImageInfo, "DateCreated">,
  values: Pick<ImageInfo, "DateCreated">,
  missing: ReturnType<typeof useRights>["missing"],
): string | null {
  if (!isLater(values.DateCreated, stored.DateCreated)) return null;
  const why = blockedText(missing("ImageDelete", { day: dayOf(stored) || undefined }));
  return why ? laterFault(what, stored.DateCreated, values.DateCreated, why) : null;
}

const categoryName = ({ Defs }: Lists, number: number | null) =>
  Defs.find((one) => one.DefNum === number)?.ItemName ?? "none";
const providerName = ({ Providers }: Lists, number: number | null) =>
  Providers.find((one) => one.ProvNum === number)?.Abbr ?? "none";

interface OneOf {
  lists: Lists;
  value: number | null;
  hint: string | undefined;
  readOnly: boolean;
  onChange: (value: number | null) => void;
}

/** A hidden category only if the item is in it. */
function Category({ lists, value, ...field }: OneOf) {
  const choices = listsOf(lists)
    .categories.filter((one) => !one.IsHidden || one.DefNum === value)
    .map((one) => ({ value: one.DefNum, text: one.IsHidden ? `${one.ItemName} (hidden)` : one.ItemName }));
  return <PickField label="Category" none="None" value={value} choices={choices} {...field} />;
}

function Provider({ lists, value, ...field }: OneOf) {
  const choices = lists.Providers.map(({ ProvNum = 0, Abbr = "", LName, FName, IsHidden }) => ({
    value: ProvNum,
    text: Abbr,
    about: [LName, FName].filter(Boolean).join(", "),
    isHidden: IsHidden,
  }));
  return <PickField label="Provider" none="None" canBeNone value={value} choices={choices} {...field} />;
}

/** Day and time of the practice, which go together. */
function When({
  value,
  stored,
  fault,
  isTried,
  hint,
  readOnly,
  onChange,
  onFault,
}: {
  value: string | null;
  stored: string | null;
  fault: string | null;
  /** Somebody wanted to save it so. */
  isTried: boolean;
  hint: string | undefined;
  readOnly: boolean;
  onChange: (value: string | null) => void;
  onFault: (fault: string) => void;
}): ReactNode {
  const timeAt = useTimeAt();
  const [given, setGiven] = useState(value);
  const [typed, setTyped] = useState(() => whenOf(value));
  const [wrong, setWrong] = useState<{ day?: string | null; seconds?: string | null }>({});
  if (value !== given) {
    setGiven(value);
    setTyped(whenOf(value));
  }
  const take = (next: typeof typed, nextWrong: typeof wrong) => {
    setTyped(next);
    setWrong(nextWrong);
    const found =
      nextWrong.day ??
      nextWrong.seconds ??
      (next.day === null ? "Please enter a date." : next.seconds === null ? "Please enter a time." : null);
    if (found !== null) return onFault(found);
    const made = storedWhen(next, stored, timeAt);
    setGiven(made);
    onChange(made);
  };
  return (
    <Fields>
      <DateField
        label="Date"
        required
        value={typed.day}
        readOnly={readOnly}
        hint={hint}
        fault={isTried && !wrong.day && typed.day === null ? "Please enter a date." : fault}
        onChange={(day, fault) => take({ ...typed, day }, { ...wrong, day: fault })}
      />
      <SecondsField
        label="Time"
        required
        value={typed.seconds}
        readOnly={readOnly}
        fault={isTried && !wrong.seconds && typed.seconds === null ? "Please enter a time." : null}
        onChange={(seconds, fault) => take({ ...typed, seconds }, { ...wrong, seconds: fault })}
      />
    </Fields>
  );
}

/** The shared field for a time ends at the minute. */
function SecondsField({
  value,
  onChange,
  fault,
  ...field
}: FieldProps & {
  value: number | null;
  onChange: (value: number | null, fault: string | null) => void;
  readOnly: boolean;
}) {
  const show = (seconds: number | null) => (seconds === null ? "" : secondsText(seconds));
  const [text, setText] = useState(show(value));
  const [given, setGiven] = useState(value);
  const [isLeft, setLeft] = useState(true);
  const typed = readSeconds(text);
  if (value !== given) {
    setGiven(value);
    if (value !== typed.value) setText(show(value));
  }
  return (
    <TextField
      {...field}
      value={text}
      fault={(isLeft ? typed.fault : null) ?? fault}
      onChange={(next) => {
        setLeft(false);
        setText(next);
        const read = readSeconds(next);
        onChange(read.value, read.fault);
      }}
      onBlur={() => {
        setLeft(true);
        if (typed.fault === null) setText(show(typed.value));
      }}
    />
  );
}
