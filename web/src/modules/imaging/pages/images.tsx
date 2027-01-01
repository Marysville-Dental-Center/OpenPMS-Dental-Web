// SPDX-License-Identifier: AGPL-3.0-or-later
// The place "Imaging" (docs/pages/images.md): a patient's images under their categories, the chosen one beside them.
import { useRouter } from "@tanstack/react-router";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Schemas } from "../../../api/types";
import { type InAddress, useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { usePatient } from "../../../app/patient";
import { addressFor } from "../../../app/places";
import { type Permission, useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import type { Point } from "../../../ui/image-viewer/geometry";
import { Menu, MenuButton, type MenuEntries, type MenuEntry } from "../../../ui/Menu";
import { Empty, Loading } from "../../../ui/States";
import { useAdopted } from "../adopt";
import { type ImageRow, keyOf } from "../answers";
import { type Category, categoriesOf, categoryForNew, type Lists } from "../categories";
import { NOT_YET } from "../changes/rights";
import { choosing, only, type Several } from "../changes/several";
import { nameOfRow } from "../changes/whole";
import { FormsPanel } from "../Forms";
import { ChosenDocument, NotHere } from "../Item";
import { ItemHead } from "../ItemHead";
import { keep, openedSetting, widthSetting } from "../keep";
import { ListEdge, withinWidth } from "../ListEdge";
import { ChosenMount } from "../Mounted";
import { usePrintAll } from "../out/PrintAll";
import { PictureStrip } from "../PictureStrip";
import { Query } from "../Query";
import { remember, remembered } from "../remembered";
import { type Chosen, Selector } from "../Selector";
import severalStyles from "../Several.module.css";
import { countOf, SeveralHead } from "../SeveralHead";
import { useSmallPictures } from "../small";
import { byRow, hasOwnPage, useEntries, useSeveralEntries } from "../useEntries";
import { type Filing, type Receiver, useListDrag } from "../useListDrag";
import { useNew } from "../useNew";
import { useWhole } from "../useWhole";
import { WithLists } from "../WithLists";
import styles from "./images.module.css";

export default function Images({ number: patNum }: PageProps) {
  const { PatNum: selected } = usePatient();
  // The patient's bar and the address change one after the other. In between, nobody's images stand below another name.
  if (!patNum || selected !== patNum) return <Loading />;
  return <OnePatient key={patNum} patNum={patNum} />;
}

function OnePatient({ patNum }: { patNum: number }) {
  /** In the page's head, for what needs to know which category is chosen. */
  const [head, setHead] = useState<HTMLElement | null>(null);
  return (
    <div className={styles.page}>
      <PageHead
        title="Imaging"
        actions={
          <>
            <Camera />
            <Button why={NOT_YET}>Import</Button>
            <span className={styles.headPlace} ref={setHead} />
            <Button icon="imaging" why={NOT_YET}>
              Mount / Acquire
            </Button>
          </>
        }
      />
      <Query
        name="getImagesModule"
        inputs={{ Path: { PatNum: patNum }, Query: { Parts: ["List"] } }}
        patNum={patNum}
        isOpening
      >
        {(module) => <WithLists>{(lists) => <Checked {...{ patNum, module, lists, head }} />}</WithLists>}
      </Query>
    </div>
  );
}

/** The captures come in from every computer and are nobody's yet, so they have a page of their own. */
const forCaptures: readonly Permission[] = ["ImageCreate", "ImageEdit", "ImageDelete"];

function Camera() {
  const router = useRouter();
  const { missingAny } = useRights();
  const captures = addressFor("unassigned-images");
  return (
    <MenuButton
      entries={[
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

  const choose = (next: Chosen) => {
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
  const open = (one: ImageRow) => {
    if (one.DocNum !== undefined && hasOwnPage(one)) openDocument(one.DocNum);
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
  const single = useEntries({ row, patNum, hasTeeth: lists.hasTeeth, acts, onOpen: open });
  const ofAll = useSeveralEntries(rowsOfAll, acts);
  const entries: MenuEntries = isSeveral ? [ofAll.group, "line", ofAll.remove] : single;
  const [menu, setMenu] = useState<Point | null>(null);
  // Who opens the menu of a row chooses it, so that what it names is what shows.
  const onMenu = (_: ImageRow, at: Point) => setMenu(at);
  const loadSmall = useSmallPictures(patNum);
  const printAllOf = usePrintAll(patNum);
  const [categoryMenu, setCategoryMenu] = useState<{ category: Category; at: Point } | null>(null);
  const receiver = useRef<Receiver | null>(null);

  // ---- New ones ---------------------------------------------------------------------------------------------------------------------------

  const { open: openBeside } = useSidePanel();
  const openNew = useNew(patNum);
  /** It is chosen and its details open. Who leaves them without saving takes it back, and what was chosen before is chosen again. */
  const showNew = (docNum: number, word: string, into: number, about: { name: string; who: string }) => {
    const before = latest.current.chosen;
    flushSync(() => choose({ item: `document ${docNum}` }));
    const onTakenBack = () => {
      const { chosen: now } = latest.current;
      if (now && "item" in now && now.item === `document ${docNum}`)
        flushSync(() => choose(before ?? { category: into }));
    };
    void openNew({ docNum, word, ...about, onTakenBack });
  };
  const openForms = () => {
    const into = categoryForNew(category?.number, lists);
    const onAdded = (docNum: number, form: { name: string; who: string }) =>
      showNew(docNum, "form", into?.DefNum ?? 0, form);
    void openBeside(<FormsPanel patNum={patNum} category={into} onAdded={onAdded} />, {
      name: `forms for ${patNum} into ${into?.DefNum}`,
    });
  };

  // ---- Dragged to another category -----------------------------------------------------------------------------------------------------

  const { missing } = useRights();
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
  const incoming = useMemo(() => (isIncoming ? { over } : null), [isIncoming, over]);
  const all = categories.map((one) => one.number);

  return (
    <div className={styles.parts} data-list={hasList ? "open" : "closed"}>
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
        </div>
        <div className={styles.tree}>
          <Selector
            categories={categories}
            opened={inList}
            onOpened={(number, isOpen) => setOpened([number], isOpen)}
            chosen={chosen}
            onChoose={choose}
            others={others}
            onSeveral={chooseMore}
            isAdding={isAdding}
            over={overCategory}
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
          <Button pressed={hasList} onPress={() => setHasList(!hasList)}>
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
        {isSeveral && <SeveralHead rows={rowsOfAll} {...ofAll} progress={acts.progress} onOne={chooseOne} />}
        {row && !isSeveral && (
          <ItemHead row={row} patNum={patNum} entries={entries} onOpen={open} actions={setActions} />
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
              <p>To add one, use the Windows app.</p>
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
              head={isSeveral ? null : actions}
              entries={single}
              isIdle={isSeveral}
              hasTeeth={lists.hasTeeth}
              receiver={receiver}
              incoming={incoming}
            />
          ) : (
            <ChosenDocument key={item} patNum={patNum} docNum={row.DocNum ?? 0} />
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
      {head && createPortal(<Button onPress={openForms}>Forms</Button>, head)}
    </div>
  );
}

const PrintAllButton = ({ entry: { text, onSelect, why } }: { entry: MenuEntry }) => (
  <div className={styles.printAll}>
    <Button icon="print" why={why} onPress={onSelect}>
      {text}
    </Button>
  </div>
);
