// SPDX-License-Identifier: AGPL-3.0-or-later
// The place "Image viewer" (docs/pages/viewer.md): one image by itself, and the others of its mount by the keys Left and Right.
import { useQuery } from "@tanstack/react-query";
import { useCanGoBack, useRouter } from "@tanstack/react-router";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Schemas } from "../../../api/types";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { isPrefOn, prefOf, useLists } from "../../../app/lists";
import { PatientHeader } from "../../../app/PatientHeader";
import { useSidePanel } from "../../../app/panel";
import { usePatient } from "../../../app/patient";
import { SelectPatient } from "../../../app/SelectPatient";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate } from "../../../ui/dates";
import { useKeys } from "../../../ui/keys";
import { MenuButton, type MenuEntry } from "../../../ui/Menu";
import { Empty, Loading } from "../../../ui/States";
import { fileKindOf } from "../answers";
import { dayOf } from "../categories";
import { Enhance } from "../Enhance";
import { isEnhanceWanted } from "../enhanceFirst";
import { fullPicture, type Shown, useOpenSize } from "../full";
import { DocumentContent } from "../Item";
import { useMoreOf } from "../ItemHead";
import { partsOf } from "../layout";
import { NoteAndSignature } from "../NoteAndSignature";
import { Query } from "../Query";
import { SizeRotation } from "../SizeRotation";
import { teethWords } from "../teeth";
import { useEnhance } from "../useEnhance";
import styles from "./viewer.module.css";

/** The image to which somebody has just gone within a mount. Each has a page of its own, but the patient was opened with the first. */
let steppedTo: number | null = null;
/** Whether the window began with an image, also after such a step. */
let beganHere = false;

export default function Viewer({ number: docNum }: PageProps) {
  const { PatNum, stay } = usePatient();
  const [isAlone] = useState(PatNum === null || (beganHere && steppedTo === docNum));
  const isStep = useRef(steppedTo !== null && steppedTo === docNum);
  useEffect(() => {
    steppedTo = null;
  }, []);
  // A window that begins with an image shows its patient, and neither leads the other windows to them nor goes along with those, as long as it
  // shows images.
  useEffect(() => {
    beganHere = isAlone;
    return isAlone ? stay() : undefined;
  }, [isAlone, stay]);
  if (!docNum) return <Empty title="There is no such image" />;
  return (
    <Query key={docNum} name="getDocumentView" inputs={{ Path: { DocNum: docNum } }}>
      {(view) =>
        view.Document.DocNum === docNum && view.Document.PatNum ? (
          <OfPatient view={view} patNum={view.Document.PatNum} isStep={isStep} />
        ) : (
          <Empty title="This image has no patient">
            <p>It isn't shown here.</p>
          </Empty>
        )
      }
    </Query>
  );
}

/** Nothing of an image shows before the patient's bar shows its patient, and nothing any more once it shows another one. */
function OfPatient({
  view,
  patNum,
  isStep,
}: {
  view: Schemas["DocumentView"];
  patNum: number;
  isStep: RefObject<boolean>;
}) {
  const { PatNum: selected, select } = usePatient();
  const { open } = useSidePanel();
  const [isTaken, setTaken] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each image, and not again when somebody selects another patient
  useEffect(() => {
    void select(patNum).then(() => setTaken(true));
  }, [patNum]);

  if (selected !== patNum) {
    if (!isTaken) return <Loading />;
    return (
      <Empty title="Another patient is selected">
        <p>The image that was here isn't theirs, so it doesn't show any more.</p>
        <Button onPress={() => void select(patNum)}>Show the image and select its patient again</Button>
      </Empty>
    );
  }
  return (
    <div className={styles.whole}>
      {/* The frame shows it only at an address with the patient in it, and no image stands without a name above it. */}
      <PatientHeader PatNum={patNum} isScrolled={false} onSelectPatient={() => void open(<SelectPatient />)} />
      <Entered patNum={patNum} isStep={isStep}>
        <One view={view} patNum={patNum} />
      </Entered>
    </div>
  );
}

/** This enters the opening in the patient's log, also for who comes by a link. Without it nothing shows. */
function Entered({ patNum, isStep, children }: { patNum: number; isStep: RefObject<boolean>; children: ReactNode }) {
  const [isOpening] = useState(!isStep.current);
  useEffect(() => {
    // With another patient in between it is an opening again.
    isStep.current = false;
  }, [isStep]);
  return (
    <Query
      name="getImagesModule"
      inputs={{ Path: { PatNum: patNum }, Query: { Parts: ["List"] } }}
      patNum={patNum}
      isOpening={isOpening}
    >
      {() => children}
    </Query>
  );
}

function One({ view, patNum }: { view: Schemas["DocumentView"]; patNum: number }) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const { Document: document, Place } = view;
  const { lists } = useLists("Prefs");
  const teeth =
    document.ToothNumbers &&
    lists &&
    teethWords(document.ToothNumbers, Number(prefOf(lists.Prefs, "UseInternationalToothNumbers")) || 0);
  const list = `/patients/${patNum}/images?${Place ? `mount=${Place.MountNum}` : `document=${document.DocNum}`}`;
  useKeys([
    {
      keys: "Esc",
      does: "Back to where you came from",
      run: () => (canGoBack ? router.history.back() : router.history.push(list)),
    },
  ]);
  const enhancing = useEnhance(view, patNum);
  const { undo, redo, canUndo, canRedo } = enhancing;
  const canEnhance = canShow(view);
  const [isOpen, setOpen] = useState(() => !window.matchMedia(NARROW).matches);
  const controls = useRef<HTMLDivElement>(null);
  const toControls = () => {
    flushSync(() => setOpen(true));
    controls.current?.querySelector<HTMLElement>("button[aria-pressed=true], button, input")?.focus();
  };
  useKeys(canEnhance ? [{ keys: "A", does: "To the controls of Enhance", run: toControls }] : []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as it opens
  useEffect(() => {
    // In a moment, as the page itself isn't through with opening yet.
    if (isEnhanceWanted(document.DocNum ?? 0) && canEnhance) setTimeout(toControls);
  }, []);
  // What the part above the image reads anyway. Nothing is asked for here.
  const mount = useApi(
    "getMountView",
    { Path: { MountNum: Place?.MountNum ?? 0 } },
    { shown: { PatNums: [patNum] }, isOn: false },
  ).data?.data;
  const size = useOpenSize(view);
  const slot = mount?.Items.find((item) => Place && item.MountItemNum === document.MountItemNum);
  const isBeside = slot !== undefined && (slot.ItemOrder ?? 0) < 1;
  const [isSizing, setSizing] = useState(false);
  const sizing = useRef<HTMLFormElement>(null);
  const toSize = () => {
    flushSync(() => setSizing(true));
    sizing.current?.querySelector("input")?.focus();
  };
  const whyNoSize = !size
    ? "The image isn't here yet."
    : Place && !slot
      ? "The mount isn't read yet."
      : isBeside
        ? "This image is in no slot of its mount."
        : undefined;
  const first: MenuEntry[] = [
    { text: "Undo", icon: "undo", keys: "Ctrl+Z", onSelect: undo, why: canUndo ? undefined : "Nothing to take back." },
    { text: "Redo", keys: "Ctrl+Y", onSelect: redo, why: canRedo ? undefined : "Nothing was taken back." },
    {
      text: "Size/Rotation",
      onSelect: toSize,
      why: whyNoSize,
    },
  ];
  const hasTeeth = !lists || !isPrefOn(lists.Prefs, "PracticeIsMedicalOnly");
  const entries = useMoreOf({ view, patNum, hasTeeth, first: canEnhance ? first : [] });
  return (
    <div className={styles.page}>
      <PageHead
        title={document.Description || "Image"}
        about={[document.DateCreated && `Taken ${shortDate(dayOf(document))}`, teeth].filter(Boolean).join(" · ")}
        actions={
          <>
            {canEnhance && (
              <Button pressed={isOpen} onPress={() => setOpen(!isOpen)}>
                Enhance
              </Button>
            )}
            <Button onPress={() => router.history.push(list)}>{Place ? "The whole mount" : "All images"}</Button>
            <MenuButton icon="more" iconOnly entries={entries}>
              More for this image
            </MenuButton>
          </>
        }
      >
        {Place && (
          <Query name="getMountView" inputs={{ Path: { MountNum: Place.MountNum } }} patNum={patNum}>
            {(mount) => <InMount mount={mount} patNum={patNum} view={view} />}
          </Query>
        )}
      </PageHead>
      <div className={styles.parts}>
        <div className={styles.card}>
          <div className={styles.large}>
            <DocumentContent view={view} enhancing={enhancing} entries={entries} />
          </div>
          <NoteAndSignature view={view} />
        </div>
        {canEnhance && (isOpen || isSizing) && (
          <div className={styles.side}>
            {isSizing && size && (!Place || slot) && (
              <SizeRotation
                document={document}
                image={size}
                slot={slot ? { width: slot.Width ?? 0, height: slot.Height ?? 0 } : null}
                enhancing={enhancing}
                onClose={() => setSizing(false)}
                box={sizing}
              />
            )}
            {isOpen && <Enhance view={view} mount={mount} enhancing={enhancing} box={controls} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** Where the controls stand below the image and not beside it (viewer.module.css). */
const NARROW = "(max-width: 60rem)";

/** "Image 3 of 18", and the way to the one before and after: the slots with an image, by their number. It stops at both ends. */
function InMount({
  mount,
  patNum,
  view,
}: {
  mount: Schemas["MountView"];
  patNum: number;
  view: Schemas["DocumentView"];
}) {
  const router = useRouter();
  const inSlots = partsOf(mount)
    .places.map(({ document }) => document)
    .filter((document) => document?.PatNum === patNum)
    .map((document) => document?.DocNum);
  const at = inSlots.indexOf(view.Document.DocNum);
  const [before, next] = [-1, 1].map((by) =>
    mount.Documents.find(({ Document }) => at >= 0 && Document.DocNum === inSlots[at + by]),
  );
  const go = (by: number) => {
    const next = at < 0 ? undefined : inSlots[at + by];
    // In place of this address, so that Back leads out of the mount and not through all of it.
    if (!next) return;
    steppedTo = next;
    router.history.replace(`/images/${next}`);
  };
  useKeys([
    { keys: "ArrowLeft", does: "The image before in the mount", run: () => go(-1) },
    { keys: "ArrowRight", does: "The next image in the mount", run: () => go(1) },
  ]);
  if (at < 0) return <span>Beside the mount</span>;
  return (
    <span className={styles.steps}>
      {next && <Ahead shown={next} after={view} />}
      {before && <Ahead shown={before} after={next ?? view} />}
      <Button
        kind="subtle"
        icon="left"
        iconOnly
        onPress={() => go(-1)}
        why={at === 0 ? "This is the first." : undefined}
      >
        Image before
      </Button>
      {`Image ${at + 1} of ${inSlots.length}`}
      <Button
        kind="subtle"
        icon="right"
        iconOnly
        onPress={() => go(1)}
        why={at === inSlots.length - 1 ? "This is the last." : undefined}
      >
        Next image
      </Button>
    </span>
  );
}

/** Fetches an image that somebody will probably open next, once the one named `after` is there or has failed: one at a time. */
function Ahead({ shown, after }: { shown: Shown; after: Shown }) {
  const isDue = useQuery({ ...fullPicture(after), enabled: false }).isFetched || !canShow(after);
  useQuery({ ...fullPicture(shown), enabled: isDue && canShow(shown) });
  return null;
}
const canShow = ({ Document, IsNoteFile }: Shown) => fileKindOf(Document) === "picture" && !IsNoteFile;
