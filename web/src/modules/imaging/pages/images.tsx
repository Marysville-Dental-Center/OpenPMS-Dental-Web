// SPDX-License-Identifier: AGPL-3.0-or-later
// The place "Imaging" (docs/pages/images.md): a patient's images under their categories, the chosen one beside them.
import { useRouter } from "@tanstack/react-router";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { currentSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { type InAddress, useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { usePatient } from "../../../app/patient";
import { addressFor } from "../../../app/places";
import { programLinks } from "../../../app/program-links";
import { type Permission, useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import type { Point } from "../../../ui/image-viewer/geometry";
import { Menu, MenuButton, type MenuEntries, type MenuEntry } from "../../../ui/Menu";
import { Empty, Loading } from "../../../ui/States";
import { useAdopted } from "../adopt";
import { fileKindOf, type ImageRow, keyOf } from "../answers";
import { type Category, categoriesOf, categoryForNew, type Definition, type Lists } from "../categories";
import { NOT_YET } from "../changes/rights";
import { choosing, only, type Several } from "../changes/several";
import { nameOfRow } from "../changes/whole";
import { wantEnhance } from "../enhanceFirst";
import { FormsPanel } from "../Forms";
import { ImportPanel } from "../Import";
import { useInfo } from "../Info";
import { ChosenDocument, NotHere } from "../Item";
import { ItemHead } from "../ItemHead";
import type { Given } from "../incoming";
import { keep, openedSetting, widthSetting } from "../keep";
import { ListEdge, withinWidth } from "../ListEdge";
import { EditLayout } from "../layout-edit/EditLayout";
import { editLayout, useLayoutWanted } from "../layout-edit/wanted";
import { ChosenMount } from "../Mounted";
import { cameraCategory, categoriesForPhotos, type PhotoLayout, photoLayoutsOf, useNewMount } from "../newMount";
import { type Copied, copiedItem } from "../out/copied";
import { usePrintAll } from "../out/PrintAll";
import { PictureStrip } from "../PictureStrip";
import { Query } from "../Query";
import { remember, remembered } from "../remembered";
import { type Chosen, Selector } from "../Selector";
import severalStyles from "../Several.module.css";
import { countOf, SeveralHead } from "../SeveralHead";
import { pagesWords } from "../scan/pages";
import { ScanPanel } from "../scan/ScanPanel";
import { useScan } from "../scan/useScan";
import { BeforeAfter } from "../sharing/BeforeAfter";
import { useSharingEntries } from "../sharing/useSharingEntries";
import { useSmallPictures } from "../small";
import { useCopies } from "../useCopies";
import { byRow, hasOwnPage, useEntries, useSeveralEntries } from "../useEntries";
import { type FileGoal, useFileDrop } from "../useFileDrop";
import { type Order, useImport } from "../useImport";
import { type Filing, type MountPlace, type Receiver, useListDrag } from "../useListDrag";
import { useNew } from "../useNew";
import { type Pasted, readPasted, usePasteKey } from "../usePaste";
import { useWhole } from "../useWhole";
import { WithLists } from "../WithLists";
import { canWatch } from "../watching/folder";
import { type Into, useWatch } from "../watching/useWatch";
import { WatchCard } from "../watching/WatchCard";
import { useWho } from "../who";
import styles from "./images.module.css";

export default function Images({ number: patNum }: PageProps) {
  const { PatNum: selected } = usePatient();
  // The patient's bar and the address change one after the other. In between, nobody's images stand below another name.
  if (!patNum || selected !== patNum) return <Loading />;
  return <OnePatient key={patNum} patNum={patNum} />;
}

/** Where a paste goes. */
type PasteInto = { category: Definition | undefined } | { mount: MountPlace };

function OnePatient({ patNum }: { patNum: number }) {
  /** In the page's head, for what needs to know which category is chosen. */
  const [head, setHead] = useState<HTMLElement | null>(null);
  return (
    <div className={styles.page}>
      <PageHead
        title="Imaging"
        actions={
          <>
            <span className={styles.headPlace} ref={setHead} />
          </>
        }
      />
      <BeforeAfter patNum={patNum}>
        <Query
          name="getImagesModule"
          inputs={{ Path: { PatNum: patNum }, Query: { Parts: ["List"] } }}
          patNum={patNum}
          isOpening
        >
          {(module) => <WithLists>{(lists) => <Checked {...{ patNum, module, lists, head }} />}</WithLists>}
        </Query>
      </BeforeAfter>
    </div>
  );
}

/** The captures come in from every computer and are nobody's yet, so they have a page of their own. */
const forCaptures: readonly Permission[] = ["ImageCreate", "ImageEdit", "ImageDelete"];

/** Taking photos with the camera, or bringing them in from files. */
function Camera({ patNum, onFiles }: { patNum: number; onFiles: (layout: PhotoLayout) => void }) {
  const router = useRouter();
  const { missing, missingAny } = useRights();
  const { lists } = useLists("MountDefs", "MountItemDefs", "MountItemDefGuides");
  const layouts = lists && photoLayoutsOf(lists.MountDefs, lists.MountItemDefs, lists.MountItemDefGuides);
  const captures = addressFor("unassigned-images");
  const go = (query: string) => {
    const address = addressFor("camera", "", patNum);
    if (address) router.history.push(`${address}${query}`);
  };
  return (
    <MenuButton
      entries={[
        { text: "Same views as last time", ...missing("ImageCreate"), onSelect: () => go("") },
        {
          text: "Take pictures",
          note: "A first set of photos",
          ...missing("ImageCreate"),
          onSelect: () => go("?views=usual"),
        },
        "line",
        ...(layouts ?? []).map((one) => ({
          text: `New "${one.name}" from files...`,
          ...missing("ImageCreate"),
          onSelect: () => onFiles(one),
        })),
        ...(layouts?.length === 0
          ? [{ text: "No photo mounts", why: "A layout for photos is added in Setup, Imaging.", onSelect: () => {} }]
          : []),
        "line",
        { text: "Quick photos", why: NOT_YET, onSelect: () => {} },
        "line",
        {
          text: "Unassigned captures",
          ...missingAny(forCaptures),
          onSelect: () => captures && router.history.push(captures),
        },
      ]}
    >
      Camera
    </MenuButton>
  );
}

/** The program links that Setup has put on this page. Nothing when there is none. */
function OtherPrograms({ patNum }: { patNum: number }) {
  const { lists } = useLists("ToolButItems", "Programs");
  const links = lists ? programLinks(lists, "ImagingModule", patNum) : [];
  return links.length > 0 && <MenuButton entries={links}>Other programs</MenuButton>;
}

function Checked({
  patNum,
  module,
  lists,
  head,
}: {
  patNum: number;
  module: Schemas["ImagesModule"];
  lists: Lists;
  head: HTMLElement | null;
}) {
  if (module.PatNum !== patNum) return <NotHere />;
  if (module.Family.Members.find((one) => one.PatNum === patNum)?.PatStatus === "Deleted")
    return <Empty title="This patient was deleted" />;
  return <ImagesOf patNum={patNum} rows={module.Images ?? []} lists={lists} head={head} />;
}

// ---- What is chosen stands in the address, so that Back, a bookmark and a second tab come to the same image ----

function chosenIn(wanted: InAddress): Chosen | null {
  for (const [name, kind] of [
    ["document", "document"],
    ["mount", "mount"],
  ] as const) {
    const number = wanted[name];
    if (number && /^\d+$/.test(number)) return { item: `${kind} ${Number(number)}` };
  }
  return null;
}
const searchOf = (chosen: Chosen | null) => (chosen && "item" in chosen ? `?${chosen.item.replace(" ", "=")}` : "");

/** So long the choice must rest before the address takes it: a browser allows only so many changes in a short time. */
const REST = 300;

function useChosen(): [Chosen | null, (chosen: Chosen) => void, () => void] {
  const router = useRouter();
  const [address] = useAddress();
  const [chosen, setChosen] = useState<Chosen | null>(() => {
    const { category } = remembered();
    return chosenIn(address) ?? (category === null ? null : { category });
  });
  const written = useRef(searchOf(chosenIn(address)));

  // A link on this page, or the button Back, leads to another image.
  useEffect(() => {
    const wanted = chosenIn(address);
    const now = searchOf(wanted);
    if (now === written.current) return;
    written.current = now;
    if (wanted) setChosen(wanted);
  }, [address]);

  const write = () => {
    const now = searchOf(chosen);
    if (now === written.current) return;
    written.current = now;
    // Not by `useAddress`: it writes only after the question about what isn't saved. Nobody leaves the page by this, and it must stand before
    // the step to another page that may follow at once.
    router.history.replace(`${router.history.location.pathname}${now}`, undefined, { ignoreBlocker: true });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: written once the choice rests
  useEffect(() => {
    const timer = setTimeout(write, REST);
    return () => clearTimeout(timer);
  }, [chosen]);
  return [chosen, setChosen, write];
}

/** So long an arrow key may be held from one image to the next without each of them being read. */
const HELD = 200;

/** The first choice at once; of those that follow quickly only the last. */
function useRested(item: string | null): string | null {
  const [rested, setRested] = useState(item);
  const last = useRef(0);
  useEffect(() => {
    const now = performance.now();
    const wait = now - last.current < HELD ? HELD : 0;
    last.current = now;
    const timer = setTimeout(() => setRested(item), wait);
    return () => clearTimeout(timer);
  }, [item]);
  return rested;
}

// ---- The page -------------------------------------------------------------------------------------------------------------------------

function ImagesOf({
  patNum,
  rows,
  lists,
  head,
}: {
  patNum: number;
  rows: readonly ImageRow[];
  lists: Lists;
  head: HTMLElement | null;
}) {
  useAdopted(patNum);
  const router = useRouter();
  const tell = useTell();
  const categories = useMemo(() => categoriesOf(rows, lists), [rows, lists]);
  const [chosen, setChosen, writeAddress] = useChosen();
  const [changed, setChanged] = useState(() => remembered().opened);
  const [width, setWidth] = useState(() => remembered().width ?? lists.width);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [hasList, setHasList] = useState(chosen === null || !("item" in chosen));
  /** On a wide screen, where the list is there unless somebody puts it away for a larger image. As in the Windows app this isn't kept. */
  const [isAway, setAway] = useState(false);
  const hideButton = useRef<HTMLButtonElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  /** The keyboard goes to the button that does the opposite, as the one that was pressed is gone. */
  const putAway = (isNow: boolean) => {
    flushSync(() => setAway(isNow));
    (isNow ? listButton : hideButton).current?.focus();
  };

  const item = chosen && "item" in chosen ? chosen.item : null;
  const rested = useRested(item);
  const row = item === null ? undefined : rows.find((one) => keyOf(one) === item);
  const category = categories.find((one) =>
    chosen && "category" in chosen ? one.number === chosen.category : row && one.rows.includes(row),
  );

  const opened = useMemo(() => {
    const now = new Set(lists.opened);
    for (const [number, isOpen] of changed) isOpen ? now.add(number) : now.delete(number);
    return now;
  }, [lists, changed]);
  const setOpened = (numbers: readonly number[], isOpen: boolean) => {
    keep(numbers.filter((number) => opened.has(number) !== isOpen).map((number) => openedSetting(number, isOpen)));
    const next = new Map(changed);
    for (const number of numbers) next.set(number, isOpen);
    setChanged(next);
    setClosedOver(isOpen ? null : item);
    remember({ opened: next });
  };
  // What a link or the strip chose is to be seen in the list, until somebody closes its category. This isn't remembered, as in the
  // Windows app.
  const [closedOver, setClosedOver] = useState<string | null>(null);
  const holds = row && item !== closedOver ? category?.number : undefined;
  const inList = useMemo(
    () => (holds === undefined || opened.has(holds) ? opened : new Set([...opened, holds])),
    [opened, holds],
  );

  // ---- Several ---------------------------------------------------------------------------------------------------------------------------

  const [several, setSeveral] = useState<Several | null>(null);
  const [isAdding, setAdding] = useState(false);
  // Who comes to another one by a link or the button Back has chosen only that one. What isn't in the list any more isn't chosen either.
  const others = useMemo(
    () => new Set(row && several?.shown === item ? rows.map(keyOf).filter((key) => several.others.has(key)) : []),
    [rows, row, several, item],
  );
  const isSeveral = others.size > 0;
  // The one that shows comes last, so that it stays there until all others are deleted.
  const rowsOfAll = [
    ...categories.flatMap((one) => one.rows).filter((one) => others.has(keyOf(one))),
    ...(row ? [row] : []),
  ];
  const chooseMore = (key: string, how: "add" | "range", keys: readonly string[]) => {
    const now = item === null || !row ? null : several?.shown === item ? { ...several, others } : only(item);
    const next = choosing(now, key, how, keys);
    setChosen({ item: next.shown });
    setSeveral(next);
  };
  const chooseOne = () => {
    setSeveral(null);
    setAdding(false);
  };

  // ---- Edit Layout of the mount, in place of all this ----------------------------------------------------------------------------------

  const layoutOf = useLayoutWanted();
  const isInLayout = layoutOf !== null && row?.MountNum === layoutOf.mountNum;
  /** What is done only now and was begun before, such as an import, must not take the layout away with what was changed in it. */
  const inLayout = useRef(isInLayout);
  inLayout.current = isInLayout;
  // biome-ignore lint/correctness/useExhaustiveDependencies: when somebody asks for it, whatever is chosen
  useEffect(() => {
    if (layoutOf && item !== `mount ${layoutOf.mountNum}`) choose({ item: `mount ${layoutOf.mountNum}` });
  }, [layoutOf]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: when another one is chosen, as by the button Back
  useEffect(() => {
    if (layoutOf && item !== `mount ${layoutOf.mountNum}`) editLayout(null);
  }, [item]);
  useEffect(() => () => editLayout(null), []);

  const choose = (next: Chosen) => {
    if (inLayout.current) return;
    setChosen(next);
    setSeveral(null);
    if ("item" in next) setHasList(false);
    const at =
      "category" in next
        ? next.category
        : categories.find((one) => one.rows.some((r) => keyOf(r) === next.item))?.number;
    if (at !== undefined) remember({ category: at });
  };
  const openDocument = (docNum: number) => {
    // So that Back comes to what was chosen last.
    writeAddress();
    router.history.push(`/images/${docNum}`);
  };
  /** With the mount that is open, if one is, so that one goes on with it. */
  const openCapture = () => {
    writeAddress();
    const mount = row?.MountNum === undefined ? "" : `?mount=${row.MountNum}`;
    router.history.push(`/patients/${patNum}/capture${mount}`);
  };
  const openAtEnhance = (docNum: number) => {
    wantEnhance(docNum);
    openDocument(docNum);
  };
  const open = (one: ImageRow) => {
    if (one.DocNum === undefined) return;
    if (hasOwnPage(one)) openDocument(one.DocNum);
    else if (lists.hasPdfWindow && one.MountNum === undefined && fileKindOf(one) === "pdf")
      window.open(`/images/${one.DocNum}`, "_blank", "noopener");
  };

  // ---- What can be done with the chosen one --------------------------------------------------------------------------------------------

  const acts = useWhole(patNum, {
    onGone: (rows) => {
      // Of several what is left stays chosen. Otherwise the one above it in the list, as in the Windows app; but not for who has chosen
      // another one meanwhile.
      const now = latest.current;
      const gone = new Set(rows.map(keyOf));
      if (!(now.chosen && "item" in now.chosen)) return;
      const key = now.chosen.item;
      const rest = [...now.others].filter((one) => !gone.has(one));
      if (!gone.has(key)) return setSeveral({ shown: key, others: new Set(rest), from: key });
      const next = rest.pop();
      if (next !== undefined)
        return flushSync(() => {
          choose({ item: next });
          setSeveral({ shown: next, others: new Set(rest), from: next });
        });
      const from = now.categories.find((one) => one.rows.some((r) => keyOf(r) === key));
      const at = from?.rows.findIndex((r) => keyOf(r) === key) ?? 0;
      const above = from?.rows.slice(0, at).findLast((r) => !gone.has(keyOf(r)));
      flushSync(() => choose(above ? { item: keyOf(above) } : { category: from?.number ?? 0 }));
    },
    onSplit: (docNum) => choose({ item: `document ${docNum}` }),
    onGrouped: (mountNum) => flushSync(() => choose({ item: `mount ${mountNum}` })),
  });
  const latest = useRef({ chosen, others, categories });
  latest.current = { chosen, others, categories };
  const sharing = useSharingEntries(patNum, rows);
  const own = useEntries({
    row,
    patNum,
    hasTeeth: lists.hasTeeth,
    acts,
    onOpen: open,
    onEnhance: ({ DocNum }) => DocNum && openAtEnhance(DocNum),
  });
  const single = sharing.withSharing(own, row);
  const ofAll = useSeveralEntries(rowsOfAll, acts);
  const entries: MenuEntries = isSeveral
    ? [ofAll.group, ...sharing.ofSeveral(rowsOfAll), "line", ofAll.remove]
    : single;
  const [menu, setMenu] = useState<Point | null>(null);
  // Who opens the menu of a row chooses it, so that what it names is what shows.
  const onMenu = (_: ImageRow, at: Point) => setMenu(at);
  const loadSmall = useSmallPictures(patNum);
  const printAllOf = usePrintAll(patNum);
  const [categoryMenu, setCategoryMenu] = useState<{ category: Category; at: Point } | null>(null);
  const receiver = useRef<Receiver | null>(null);

  // ---- New ones ---------------------------------------------------------------------------------------------------------------------------

  const { open: openBeside, close: closeBeside } = useSidePanel();
  const openNew = useNew(patNum);
  /** One that was taken back shows no more, and what was chosen before is chosen again. Who has gone to another one stays there. */
  const insteadOf = (docNum: number, before: Chosen | null, into: Definition | undefined) => {
    const { chosen: now } = latest.current;
    if (now && "item" in now && now.item === `document ${docNum}`)
      flushSync(() => choose(before ?? { category: into?.DefNum ?? 0 }));
  };
  /** It is chosen and its details open. Who leaves them without saving takes it back, and what was chosen before is chosen again. */
  const showNew = (
    docNum: number,
    word: string,
    into: Definition | undefined,
    about: { name: string; who: string },
  ) => {
    const before = latest.current.chosen;
    flushSync(() => choose({ item: `document ${docNum}` }));
    const onTakenBack = () => insteadOf(docNum, before, into);
    void openNew({ docNum, word, ...about, onTakenBack });
  };
  const openForms = () => {
    const into = categoryForNew(category?.number, lists);
    const onAdded = (docNum: number, form: { name: string; who: string }) => showNew(docNum, "form", into, form);
    void openBeside(<FormsPanel patNum={patNum} category={into} onAdded={onAdded} />, {
      name: `forms for ${patNum} into ${into?.DefNum}`,
    });
  };

  // ---- Files ------------------------------------------------------------------------------------------------------------------------------

  const { missing } = useRights();
  const makeMount = useNewMount(patNum);
  const mayCreate = missing("ImageCreate");
  const ask = useAsk();
  const who = useWho(patNum);
  const openInfo = useInfo(patNum);
  const importer = useImport(patNum);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const usable = useMemo(() => lists.categories.filter((one) => !one.IsHidden), [lists]);
  const where = (): PasteInto => {
    const mount = receiver.current?.free();
    return mount ? { mount } : { category: categoryForNew(category?.number, lists) };
  };
  /** What was chosen or dropped goes to this patient, and to where it was when somebody began. */
  const bringIn = async (given: readonly Given[], into: Order["into"], isDropped: boolean) => {
    const no = blockedText(mayCreate);
    if (no) return tell({ kind: "warning", text: no });
    const began = latest.current.chosen;
    const mount = "mount" in into ? into.mount : undefined;
    const isNewMount = "layout" in into;
    const name = mount?.name ?? ("category" in into ? into.category?.ItemName : undefined);
    const files = given.length === 1 ? "1 file" : `${given.length} files`;
    if (isDropped && !mount && name && given.length > 1) {
      const text = `Into "${name}" of ${who}, each as a new document.`;
      if (!(await ask({ title: `Import ${files}?`, text, yes: `Import ${files}` })) || !isHere.current) return;
    }
    const isSame = () => latest.current.chosen === began;
    const chooseNew = (docNum: number) => flushSync(() => choose({ item: `document ${docNum}` }));
    const batch = importer({
      given,
      into,
      // Where several go can be changed first, unless somebody has said it by the place where they let them go.
      isAtOnce: !isNewMount && (given.length === 1 || isDropped || mount !== undefined),
      onAlone: (docNum, about) => {
        if (isNewMount) {
          closeBeside();
          return tell({ kind: "done", text: `Imported into a new mount "${into.layout.name}".` });
        }
        if (!mount && !isDropped) return showNew(docNum, "file", "category" in into ? into.category : undefined, about);
        const slot = mount?.slots[0];
        closeBeside();
        tell({ kind: "done", text: `Imported into ${slot ? `slot ${slot.order} of ` : ""}"${name}".` });
        // Who has gone to another one meanwhile stays there.
        if (!isSame()) return;
        if (slot) receiver.current?.choose(slot.mountItemNum);
        else chooseNew(docNum);
      },
      onLast: (docNum) => !mount && !isNewMount && isSame() && chooseNew(docNum),
      onTakenBack: (docNum) => insteadOf(docNum, began, "category" in into ? into.category : undefined),
    });
    if (!batch) return tell({ kind: "warning", text: "Files are still on their way. Wait until they are there." });
    const onInfo = (docNum: number) => {
      if (!mount && !isNewMount) chooseNew(docNum);
      void openInfo({ docNum }, { over: batch });
    };
    if (
      await openBeside(
        <ImportPanel {...{ patNum, batch, onInfo }} categories={isNewMount ? categoriesForPhotos(lists) : usable} />,
      )
    )
      batch.begin();
  };
  const startScan = useScan(patNum);
  /** The patient and the category are those at the press, whatever is chosen while the scanner works. */
  const openScan = () => {
    const into = categoryForNew(category?.number, lists);
    const began = latest.current.chosen;
    void startScan(
      (work) => openBeside(<ScanPanel {...{ patNum, work, category: into }} categories={usable} />),
      (docNum, count) => {
        closeBeside();
        tell({ kind: "done", text: `${pagesWords(count)} filed.` });
        if (latest.current.chosen === began) flushSync(() => choose({ item: `document ${docNum}` }));
      },
    );
  };
  const picker = useRef<HTMLInputElement>(null);
  /** What was decided at the press, as the window for choosing files may stand open for long. */
  const pickedFor = useRef<{ into: Order["into"]; session: ReturnType<typeof currentSession> } | null>(null);
  const pickFiles = (into: Order["into"]) => {
    pickedFor.current = { into, session: currentSession() };
    picker.current?.click();
  };
  const pickForMount = (layout: PhotoLayout) =>
    pickFiles({
      ...{ category: cameraCategory(lists), layout, make: makeMount },
      onMade: ({ mountNum }) => flushSync(() => choose({ item: `mount ${mountNum}` })),
    });
  const copies = useCopies(patNum);
  /** An item that was copied in this program comes with its details (ControlImageDisplay.cs, ToolBarPasteTypeAndKey). */
  const pasteItem = async (item: Copied, into: PasteInto) => {
    const began = latest.current.chosen;
    const made = await copies(item, into);
    if (!made) return;
    const there = "mountNum" in made ? "The mount that was pasted" : "The copy";
    if (!isHere.current) return tell({ kind: "done", text: `${there} is among the images of ${who}.` });
    const isSame = latest.current.chosen === began;
    if ("docNum" in made && !made.slot) {
      const category = "category" in into ? into.category : undefined;
      if (isSame) return showNew(made.docNum, "copy", category, { name: "Copy", who });
      return tell({ kind: "done", text: `The copy is among the images of ${who}.` });
    }
    closeBeside();
    tell({ kind: "done", text: "slot" in made ? `Pasted into slot ${made.slot?.order}.` : "The mount was pasted." });
    if (!isSame) return;
    if ("mountNum" in made) flushSync(() => choose({ item: `mount ${made.mountNum}` }));
    else if (made.slot) receiver.current?.choose(made.slot.mountItemNum);
  };
  const paste = async ({ given, isPicture }: Pasted, into: PasteInto) => {
    const no = blockedText(mayCreate);
    if (no || given.length === 0)
      return tell({ kind: "warning", text: no ?? "No picture or file is on the clipboard." });
    const session = currentSession();
    const item = isPicture && given[0] ? await copiedItem(given[0].file) : null;
    if (!isHere.current || currentSession() !== session) return;
    if (item) return pasteItem(item, into);
    if (isPicture && "mount" in into && !into.mount.isChosen)
      return tell({ kind: "warning", text: "Choose an empty slot in the mount first." });
    void bringIn(given, into, false);
  };
  usePasteKey((pasted) => void (isInLayout || paste(pasted, where())));
  const pasteByButton = async () => {
    // The browser may ask for leave first, and that can take long.
    const into = where();
    const session = currentSession();
    const pasted = await readPasted().catch(() => undefined);
    if (!isHere.current || currentSession() !== session) return;
    if (pasted) return paste(pasted, into);
    const text =
      pasted === null
        ? "No picture is on the clipboard. Files that were copied in Windows come with Ctrl+V."
        : "The browser doesn't let this page read the clipboard. Press Ctrl+V instead.";
    tell({ kind: "warning", text });
  };
  // ---- A folder that is watched ------------------------------------------------------------------------------------------------------------

  const [isWatching, setWatching] = useState(false);
  /** What it chose last. Who has chosen something else since stays there. */
  const followed = useRef<Chosen | null>(null);
  const watching = useWatch(patNum, ({ docNum, mountItemNum }, into) => {
    if (JSON.stringify(latest.current.chosen) !== JSON.stringify(followed.current)) return;
    if ("mountNum" in into) {
      if (mountItemNum) receiver.current?.choose(mountItemNum);
      return;
    }
    flushSync(() => choose({ item: `document ${docNum}` }));
    followed.current = latest.current.chosen;
  });
  const watchInto = (): Into | undefined => {
    const mount = receiver.current?.free();
    if (mount) {
      const { mountNum, name, category, slots } = mount;
      return { mountNum, name, category, from: slots[0]?.mountItemNum ?? null };
    }
    const into = categoryForNew(category?.number, lists);
    return into && { category: into.DefNum, name: into.ItemName };
  };
  const startWatching: typeof watching.start = (folder, into) => {
    followed.current = latest.current.chosen;
    return watching.start(folder, into);
  };
  const takesFiles = (goal: FileGoal) =>
    "slot" in goal
      ? receiver.current !== null
      : goal.category === null || usable.some(({ DefNum }) => DefNum === goal.category);
  const filesOver = useFileDrop(takesFiles, (given, goal) => {
    if (!("slot" in goal)) {
      void bringIn(given, { category: categoryForNew(goal.category ?? category?.number, lists) }, true);
    } else if (receiver.current) void bringIn(given, { mount: receiver.current.free(goal.slot) }, true);
  });
  const overByFiles =
    filesOver && "category" in filesOver
      ? (filesOver.category ?? categoryForNew(category?.number, lists)?.DefNum)
      : undefined;
  const slotByFiles =
    filesOver && "slot" in filesOver ? receiver.current?.free(filesOver.slot).slots[0]?.mountItemNum : undefined;

  // ---- Dragged to another category -----------------------------------------------------------------------------------------------------

  const willFile: Filing["willFile"] = (one, number) => {
    const to = lists.categories.find((category) => category.DefNum === number);
    if (!to || one.DocCategory === number) return null;
    const why = to.IsHidden
      ? "This category is hidden, so nothing new can be filed in it."
      : blockedText(byRow(missing, "ImageEdit", one));
    return { words: why ?? `To "${to.ItemName}"`, isBlocked: why !== undefined };
  };
  const file: Filing["file"] = (one, number) => {
    const will = willFile(one, number);
    if (will?.isBlocked) return tell({ kind: "warning", text: will.words });
    const name = lists.categories.find((category) => category.DefNum === number)?.ItemName ?? "";
    acts.file(one, { number, name });
  };
  const { over, category: overCategory, isIncoming, ghost, eventsOf } = useListDrag(receiver, { willFile, file });
  const incoming = useMemo(
    () => (isIncoming ? { over } : slotByFiles !== undefined ? { over: slotByFiles, isFiles: true } : null),
    [isIncoming, over, slotByFiles],
  );
  const all = categories.map((one) => one.number);

  if (isInLayout)
    return (
      <EditLayout
        {...{ patNum, mountNum: layoutOf.mountNum, begin: layoutOf.slot, toothNumbers: lists.toothNumbers }}
        onClose={() => editLayout(null)}
      />
    );
  return (
    <>
      {isWatching && (
        <WatchCard
          {...{ watching: { ...watching, start: startWatching }, who, blocked: mayCreate, into: watchInto }}
          onClose={() => setWatching(false)}
        />
      )}
      <div className={styles.parts} data-list={hasList ? "open" : "closed"} data-away={isAway}>
        <nav
          aria-label="Images of this patient"
          className={styles.list}
          id="images-list"
          style={width === null ? undefined : ({ "--list": `${withinWidth(width)}px` } as CSSProperties)}
        >
          <div className={styles.bar}>
            <Button kind="subtle" onPress={() => setOpened(all, true)}>
              Expand All
            </Button>
            <Button kind="subtle" onPress={() => setOpened(all, false)}>
              Collapse All
            </Button>
            <Button
              kind="subtle"
              pressed={isAdding}
              onPress={() => {
                if (isAdding) setSeveral(null);
                setAdding(!isAdding);
              }}
            >
              Choose several
            </Button>
            {sharing.list && (
              <Button kind="subtle" onPress={sharing.list}>
                Shared with patient
              </Button>
            )}
            <span className={styles.hide}>
              <Button ref={hideButton} kind="subtle" icon="left" iconOnly onPress={() => putAway(true)}>
                Hide the list
              </Button>
            </span>
          </div>
          <div className={styles.tree} data-takes-files="">
            <Selector
              categories={categories}
              opened={inList}
              onOpened={(number, isOpen) => setOpened([number], isOpen)}
              chosen={chosen}
              onChoose={choose}
              others={others}
              onSeveral={chooseMore}
              isAdding={isAdding}
              over={overCategory ?? overByFiles}
              onOpen={open}
              onMenu={onMenu}
              onCategoryMenu={(category, at) => setCategoryMenu({ category, at })}
              {...(!isSeveral && { dragOf: eventsOf })}
              loadPicture={loadSmall}
            />
          </div>
        </nav>
        <ListEdge
          list="images-list"
          width={width}
          onWidth={setWidth}
          onDone={(now) => {
            remember({ width: now });
            keep([widthSetting(now)]);
          }}
        />
        <div className={styles.show}>
          <div className={styles.toggle}>
            <Button
              ref={listButton}
              pressed={hasList && !isAway}
              onPress={() => {
                setHasList(isAway || !hasList);
                if (isAway) putAway(false);
              }}
            >
              List
            </Button>
          </div>
          {acts.left && (
            <Bar kind="danger" isFlat onClose={acts.forgetLeft}>
              <div className={severalStyles.left}>
                {acts.left.title}
                <ul>
                  {acts.left.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            </Bar>
          )}
          {isSeveral && (
            <SeveralHead
              rows={rowsOfAll}
              {...ofAll}
              more={sharing.ofSeveral(rowsOfAll)}
              progress={acts.progress}
              onOne={chooseOne}
            />
          )}
          {row && !isSeveral && (
            <ItemHead
              row={row}
              patNum={patNum}
              toothNumbers={lists.toothNumbers}
              entries={entries}
              onOpen={open}
              actions={setActions}
            />
          )}
          {category && (
            <PictureStrip
              key={category.number}
              patNum={patNum}
              label={category.name}
              rows={category.rows}
              chosen={item}
              others={others}
              onChoose={(one) => choose({ item: keyOf(one) })}
              onOpen={open}
              onMenu={onMenu}
              {...(!isSeveral && { dragOf: eventsOf })}
              loadPicture={loadSmall}
            />
          )}
          <div className={styles.item}>
            {item === null ? (
              <Empty title={rows.length === 0 ? "This patient has no images" : "Choose an image"}>
                <p>To add one, press Import or Paste, or drop files on a category of the list.</p>
                {chosen && category && category.rows.length > 0 && <PrintAllButton entry={printAllOf(category)} />}
              </Empty>
            ) : !row ? (
              <NotHere />
            ) : rested !== item ? (
              <Loading />
            ) : row.MountNum !== undefined ? (
              <ChosenMount
                key={item}
                patNum={patNum}
                mountNum={row.MountNum}
                toothNumbers={lists.toothNumbers}
                onOpen={openDocument}
                onEnhance={openAtEnhance}
                head={isSeveral ? null : actions}
                entries={single}
                isIdle={isSeveral}
                hasTeeth={lists.hasTeeth}
                receiver={receiver}
                incoming={incoming}
              />
            ) : (
              <ChosenDocument
                key={item}
                patNum={patNum}
                docNum={row.DocNum ?? 0}
                entries={single}
                onOpen={() => open(row)}
                hasPdfWindow={lists.hasPdfWindow}
              />
            )}
          </div>
        </div>
        {menu && row && (
          <Menu
            // Another row: made anew, at its own place.
            key={`${item} ${menu.x} ${menu.y}`}
            label="What to do with it"
            head={isSeveral ? countOf(rowsOfAll) : nameOfRow(row)}
            entries={entries}
            at={menu}
            onClose={() => setMenu(null)}
          />
        )}
        {categoryMenu && (
          <Menu
            key={`${categoryMenu.category.number} ${categoryMenu.at.x} ${categoryMenu.at.y}`}
            label="What to do with the category"
            head={categoryMenu.category.name}
            entries={[printAllOf(categoryMenu.category)]}
            at={categoryMenu.at}
            onClose={() => setCategoryMenu(null)}
          />
        )}
        {ghost}
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          aria-label="Files to import"
          onChange={({ target }) => {
            const given = [...(target.files ?? [])].map((file) => ({ file }));
            // So that the same files can be chosen once more.
            target.value = "";
            const begun = pickedFor.current;
            if (given.length > 0 && begun?.session === currentSession()) void bringIn(given, begun.into, false);
          }}
        />
        {head &&
          createPortal(
            <>
              <Camera patNum={patNum} onFiles={pickForMount} />
              <Button {...mayCreate} onPress={openScan}>
                Scan
              </Button>
              <Button {...mayCreate} onPress={() => pickFiles(where())}>
                Import
              </Button>
              <MenuButton
                icon="down"
                iconOnly
                entries={[
                  {
                    text: "Import Automatically...",
                    note: "New files of a folder, by themselves",
                    ...mayCreate,
                    ...(canWatch() ? {} : { why: "Only in Chrome and Edge on a computer." }),
                    onSelect: () => setWatching(true),
                  },
                ]}
              >
                More ways to import
              </MenuButton>
              <Button {...mayCreate} aria={{ "aria-keyshortcuts": "Control+V" }} onPress={() => void pasteByButton()}>
                Paste
              </Button>
              <Button {...mayCreate} onPress={openForms}>
                Forms
              </Button>
              <Button icon="imaging" {...mayCreate} onPress={openCapture}>
                Mount / Acquire
              </Button>
              <OtherPrograms patNum={patNum} />
            </>,
            head,
          )}
      </div>
    </>
  );
}

const PrintAllButton = ({ entry: { text, onSelect, why } }: { entry: MenuEntry }) => (
  <div className={styles.printAll}>
    <Button icon="print" why={why} onPress={onSelect}>
      {text}
    </Button>
  </div>
);
