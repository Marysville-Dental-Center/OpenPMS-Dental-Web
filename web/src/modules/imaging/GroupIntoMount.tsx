// SPDX-License-Identifier: AGPL-3.0-or-later
// The chosen single images go together into a new mount: by a layout of the practice, or as a plain grid. After the Windows app's
// FrmMountGroup.xaml.cs and ControlImages.Regroup.cs (menuItemGroupIntoMount_Click).
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { isInDoubt, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { fromArgb } from "../../ui/colors";
import { DateField } from "../../ui/DateField";
import { shortDate, useToday } from "../../ui/dates";
import { Fields, TextField } from "../../ui/Field";
import { onPicture } from "../../ui/image-viewer/onPicture";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { Failed, Loading } from "../../ui/States";
import type { ImageRow } from "./answers";
import { dayOf, type Lists } from "./categories";
import {
  categoryFor,
  columnsFor,
  dateFor,
  dayFor,
  gridOf,
  isByTeeth,
  moved,
  type Order,
  orderOf,
  turned,
} from "./changes/group";
import { toEdit } from "./changes/rights";
import { listOf } from "./changes/shown";
import { forgetImages, listIsOld, nameOfRow, seenOf } from "./changes/whole";
import styles from "./GroupIntoMount.module.css";
import { placeInSlot, type Size } from "./layout";
import type { MountPicture } from "./MountLayout";
import { loadSmaller } from "./pictures";
import { teethWords } from "./teeth";
import { WithLists } from "./WithLists";

type View = Schemas["DocumentView"];
type Slot = Schemas["MountItemDef"];

interface GroupIntoMountProps {
  patNum: number;
  rows: readonly ImageRow[];
  onGrouped: (mountNum: number) => void;
}

/** Each as it is stored now. One that isn't by itself in this patient's list any more can't go along. */
async function readImages(patNum: number, rows: readonly ImageRow[]): Promise<View[]> {
  const views = await Promise.all(
    rows.map(async ({ DocNum = 0 }) => (await ask("getDocumentView", { Path: { DocNum } })).data),
  );
  const at = views.findIndex(({ Document, Place }) => Document.PatNum !== patNum || Place);
  const gone = rows[at];
  if (gone) throw new Elsewhere(`${nameOfRow(gone)} was moved elsewhere meanwhile. Choose the images anew.`);
  return views;
}
class Elsewhere extends Error {}

export function GroupIntoMount(props: GroupIntoMountProps) {
  const { patNum, rows } = props;
  const { close } = useSidePanel();
  const [views, setViews] = useState<readonly View[] | null>(null);
  const [trouble, setTrouble] = useState<unknown>(null);
  const isOpen = useRef(true);
  const read = async () => {
    try {
      const next = await readImages(patNum, rows);
      if (isOpen.current) setViews(next);
      return true;
    } catch (error) {
      if (isOpen.current) setTrouble(error);
      return false;
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once when it opens, and again when one of them was changed
  useEffect(() => {
    isOpen.current = true;
    void read();
    return () => {
      isOpen.current = false;
    };
  }, []);
  if (views && !trouble)
    return <WithLists>{(lists) => <Form {...props} views={views} lists={lists} readAgain={read} />}</WithLists>;
  const said =
    trouble instanceof Elsewhere ? { title: trouble.message, text: "" } : trouble ? troubleOf(trouble) : null;
  return (
    <Panel title="Group into Mount" onClose={close} buttons={<Button onPress={close}>Cancel</Button>}>
      {said ? <Failed title={said.title}>{said.text && <p>{said.text}</p>}</Failed> : <Loading />}
    </Panel>
  );
}

/** What is known of the picture of an image: "none" when it can't be had. */
type Pictures = ReadonlyMap<number, MountPicture | "none">;

function usePictures(views: readonly View[]): Pictures {
  const [pictures, setPictures] = useState<Pictures>(new Map());
  const first = useRef(views);
  useEffect(() => {
    const stop = new AbortController();
    for (const { Document } of first.current) {
      const docNum = Document.DocNum ?? 0;
      const keep = (picture: MountPicture | "none") => {
        if (!stop.signal.aborted) setPictures((old) => new Map(old).set(docNum, picture));
      };
      loadSmaller(docNum, { signal: stop.signal, background: true }).then(keep, () => keep("none"));
    }
    return () => stop.abort();
  }, []);
  return pictures;
}

const GRID = 0;

function Form({
  patNum,
  views,
  lists,
  onGrouped,
  readAgain,
}: GroupIntoMountProps & { views: readonly View[]; lists: Lists; readAgain: () => Promise<boolean> }) {
  const { close } = useSidePanel();
  const { missing } = useRights();
  const memory = useQueryClient();
  const tell = useTell();
  const timeAt = useTimeAt();
  const { save, isSaving } = useSave("groupImagesIntoMount");
  const pictures = usePictures(views);
  const practice = useLists("MountDefs", "MountItemDefs").lists;
  const layouts = practice?.MountDefs ?? [];
  const slotsIn = (layout: number) =>
    practice?.MountItemDefs.filter((one) => one.MountDefNum === layout && (one.ItemOrder ?? 0) > 0).length ?? 0;
  const open = useMemo(() => lists.categories.filter((one) => !one.IsHidden), [lists]);
  const categoryOf = (layout: number | null) =>
    categoryFor(
      views,
      layout,
      open.map((one) => one.DefNum),
    );

  const [layout, setLayout] = useState(GRID);
  const [columns, setColumns] = useState(String(columnsFor(views.length)));
  const [category, setCategory] = useState(() => categoryOf(null));
  const [description, setDescription] = useState("Images");
  const taken = dateFor(views);
  const today = useToday();
  const [day, setDay] = useState<string | null>(() => dayFor(views, today));
  const [dayFault, setDayFault] = useState<string | null>(null);
  /** What somebody has arranged. Null: as the layout has it by itself. */
  const [arranged, setArranged] = useState<{ order: Order; by: "hand" | "teeth" | "date" } | null>(null);
  const [message, setMessage] = useState<ReactNode>(null);
  const [isTouched, setTouched] = useState(false);
  useUnsaved(isTouched);

  const whole = useApi("getMountDefWhole", { Path: { MountDefNum: layout } }, { isOn: layout !== GRID });
  const def = layout === GRID ? null : whole.data?.data;
  const isWholeNumber = /^\s*0*[1-9]\d*\s*$/.test(columns);
  const across = Math.min(isWholeNumber ? Number(columns) : columnsFor(views.length), views.length);
  const sizes = views.flatMap(({ Document }): Size[] => {
    const picture = pictures.get(Document.DocNum ?? 0);
    return picture && picture !== "none" ? [turned(picture, Document.DegreesRotated)] : [];
  });
  const isRead = pictures.size === views.length && (layout === GRID || def !== undefined);
  const plan = useMemo((): { mount: Size; slots: readonly Slot[] } => {
    if (!def) {
      // What isn't read yet has a slot already.
      const { mount, slots } = gridOf(sizes, across);
      return sizes.length === views.length ? { mount, slots } : gridOf([...sizes, ...blanks(views, sizes)], across);
    }
    const slots = (def.Items ?? []).filter((one) => (one.ItemOrder ?? 0) > 0);
    slots.sort((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0));
    return { mount: { width: def.Width ?? 0, height: def.Height ?? 0 }, slots };
  }, [def, across, views, sizes]);
  const { mount, slots } = plan;

  const hasTeeth = isByTeeth(views, slots);
  const { order, by } = arranged ?? {
    order: orderOf(views, slots, hasTeeth ? "teeth" : "date"),
    by: hasTeeth ? ("teeth" as const) : ("date" as const),
  };
  const arrange = (next: "hand" | "teeth" | "date") =>
    setArranged({ by: next, order: next === "hand" ? order : orderOf(views, slots, next) });
  const imageOf = (docNum: number | null) => views.find(({ Document }) => Document.DocNum === docNum);

  const table = useRef<HTMLTableElement>(null);
  /** The keyboard goes along with the image. */
  const move = (at: number, step: 1 | -1) => {
    setTouched(true);
    flushSync(() => setArranged({ by: "hand", order: moved(order, at, at + step, slots.length) }));
    const buttons = table.current?.querySelectorAll<HTMLElement>(`[data-at="${at + step}"] button`);
    buttons?.[step === 1 ? 1 : 0]?.focus();
  };

  const choose = (next: number | null) => {
    const one = layouts.find((def) => def.MountDefNum === next);
    setTouched(true);
    setLayout(next ?? GRID);
    setArranged(null);
    setDescription(one ? (one.Description ?? "") : "Images");
    setCategory(categoryOf(one?.DefaultCat ?? null));
  };

  const inSlots = order.slice(0, slots.length);
  const beside = order.slice(slots.length).filter((one) => one !== null).length;
  const inIt = views.length - beside;
  const rights = [missing("ImageCreate"), ...views.map(({ Document }) => toEdit(missing, Document))];
  const why =
    rights.map(blockedText).find(Boolean) ??
    (whole.error && layout !== GRID ? "The layout can't be read. Choose another one." : undefined) ??
    (isRead ? undefined : "The images aren't here yet.") ??
    (category === null ? "Please select a category." : undefined) ??
    dayFault ??
    (day === null ? "Please enter a date." : undefined) ??
    (layout === GRID && !isWholeNumber ? "Enter how many columns." : undefined);

  const group = async () => {
    if (why || !category || !day || isSaving) return;
    setMessage(null);
    const seen = (docNum: number | null): Schemas["ImageSeen"] | null => {
      const image = imageOf(docNum);
      if (!image) return null;
      const picture = pictures.get(docNum ?? 0);
      const size = picture && picture !== "none" && { PixelWidth: picture.width, PixelHeight: picture.height };
      return { ...seenOf(image), ...size };
    };
    const saved = await save(
      {
        Body: {
          PatNum: patNum,
          ...(layout === GRID ? { GridColumns: across } : { MountDefNum: layout }),
          DocCategory: category,
          // The whole time of the oldest image, as long as nobody takes another day.
          DateCreated: taken?.slice(0, 10) === day ? taken : timeAt(day, 0),
          Description: description.trim(),
          Slots: inSlots.map(seen),
          Unmounted: order.slice(slots.length).flatMap((docNum) => seen(docNum) ?? []),
        },
      },
      { screens: [listOf(patNum)] },
    );
    if (!saved.ok) {
      listIsOld(memory, patNum);
      if (isInDoubt(saved.error))
        return setMessage(
          "They may have been grouped: the answer was lost. Look whether the new mount stands in the list before you try again.",
        );
      if (saved.error instanceof ApiError && saved.error.status === 412) {
        const words =
          "One of the images was changed meanwhile, and nothing was grouped. They are read anew: look at them, then group them again.";
        if (await readAgain()) setMessage(words);
        return;
      }
      const { title, text } = troubleOf(saved.error);
      return setMessage(`Nothing was grouped. ${title}. ${text}`.trim());
    }
    close();
    onGrouped(saved.data.MountNum ?? 0);
    const docNums = views.map(({ Document }) => Document.DocNum ?? 0);
    forgetImages(memory, patNum, docNums, null);
    tell({ kind: "done", text: `Grouped ${imageCount(views.length)} into "${saved.data.Description || "Mount"}"` });
  };

  const placeWords = (at: number) => (at < slots.length ? String(at + 1) : "Beside");
  return (
    <Panel
      title="Group into Mount"
      hasCancel
      onClose={close}
      message={message && <Bar kind="danger">{message}</Bar>}
      buttons={
        <Button kind="primary" busy={isSaving} why={why} onPress={() => void group()}>
          {`Group ${imageCount(views.length)}`}
        </Button>
      }
    >
      <Fields>
        <PickField
          label="Layout"
          value={layout}
          choices={[
            { value: GRID, text: "Grid" },
            ...layouts.map(({ MountDefNum = 0, Description = "" }) => ({
              value: MountDefNum,
              text: `${Description} (${slotsIn(MountDefNum)} ${slotsIn(MountDefNum) === 1 ? "slot" : "slots"})`,
            })),
          ]}
          onChange={choose}
        />
        {layout === GRID && (
          <TextField
            label="Columns"
            inputMode="numeric"
            value={columns}
            fault={isWholeNumber ? null : "Enter how many columns."}
            onChange={(next) => {
              setTouched(true);
              setColumns(next);
            }}
          />
        )}
        <PickField
          label="Category"
          required
          value={category}
          choices={open.map((one) => ({ value: one.DefNum, text: one.ItemName }))}
          onChange={(next) => {
            setTouched(true);
            setCategory(next);
          }}
        />
        <DateField
          label="Date"
          required
          value={day}
          onChange={(next, fault) => {
            setTouched(true);
            setDay(next);
            setDayFault(fault);
          }}
        />
      </Fields>
      <TextField
        label="Description"
        value={description}
        maxLength={255}
        onChange={(next) => {
          setTouched(true);
          setDescription(next);
        }}
      />
      <Section
        title="Order, slot by slot"
        actions={
          <Segments
            label="Order"
            value={by}
            segments={[
              { value: "hand", text: "By hand" },
              ...(hasTeeth ? [{ value: "teeth" as const, text: "By teeth" }] : []),
              { value: "date", text: "By date" },
            ]}
            onChange={arrange}
          />
        }
      >
        <table ref={table} className={styles.order}>
          <caption className="only-read">Which image goes into which slot</caption>
          <thead>
            <tr>
              <th scope="col">Slot</th>
              <th scope="col">Image</th>
              {lists.hasTeeth && <th scope="col">Teeth</th>}
              <th scope="col">Taken</th>
              <th scope="col">
                <span className="only-read">Move</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {order.map((docNum, at) => {
              const document = imageOf(docNum)?.Document;
              const name = document?.Description || document?.FileName || "Image";
              const isLast = at === order.length - 1 && at >= slots.length;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a slot is known by its place
                <tr key={at} data-at={at}>
                  <td>{placeWords(at)}</td>
                  <td>{document ? name : <span className={styles.empty}>Empty</span>}</td>
                  {lists.hasTeeth && <td>{teethOf(document?.ToothNumbers, lists.toothNumbers)}</td>}
                  <td>{document && shortDate(dayOf(document))}</td>
                  <td className={styles.move}>
                    {document && (
                      <>
                        <Button
                          kind="subtle"
                          icon="up"
                          iconOnly
                          why={at === 0 ? "It is in the first slot." : undefined}
                          onPress={() => move(at, -1)}
                        >
                          {`Move ${name} from ${placeWords(at)} up`}
                        </Button>
                        <Button
                          kind="subtle"
                          icon="down"
                          iconOnly
                          why={isLast ? "It is the last one." : undefined}
                          onPress={() => move(at, 1)}
                        >
                          {`Move ${name} from ${placeWords(at)} down`}
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>
      <Section title="Preview">
        {isRead ? (
          <Preview
            mount={mount}
            back={fromArgb(def?.ColorBack ?? 0) ?? "#000000"}
            slots={slots}
            images={inSlots.map(imageOf)}
            pictures={pictures}
          />
        ) : (
          <Loading />
        )}
      </Section>
      <Bar kind="info">
        {`${imageCount(inIt)} ${inIt === 1 ? "goes" : "go"} into the mount, ${beside || "none"} beside it. Each keeps its own date and description, and gets the category of the mount${hasTeeth ? ". One without teeth gets those of its slot" : ""}.`}
        {views.some((view) => view.Drawings.length > 0) &&
          " Drawings made on a single image stay on that image; they show again when it is taken out of the mount."}
      </Bar>
    </Panel>
  );
}

const imageCount = (count: number) => (count === 1 ? "1 image" : `${count} images`);
const blanks = (views: readonly View[], sizes: readonly Size[]): Size[] =>
  Array.from({ length: views.length - sizes.length }, () => ({ width: 1, height: 1 }));
const teethOf = (stored: string | undefined, toothNumbers: number) =>
  stored ? teethWords(stored, toothNumbers).replace(/^(Teeth|Tooth): /, "") : "";

function Preview({
  mount,
  back,
  slots,
  images,
  pictures,
}: {
  mount: Size;
  back: string;
  slots: readonly Slot[];
  images: readonly (View | undefined)[];
  pictures: Pictures;
}) {
  const unit = Math.max(mount.width / 480, mount.height / 300, 0.001);
  return (
    <svg
      className={`${styles.preview} ${onPicture}`}
      viewBox={`0 0 ${mount.width} ${mount.height}`}
      role="img"
      aria-label={`The mount with ${slots.length} slots`}
    >
      <rect width={mount.width} height={mount.height} fill={back} />
      {slots.map(({ Xpos = 0, Ypos = 0, Width: width = 0, Height: height = 0 }, at) => {
        const document = images[at]?.Document;
        const picture = document && pictures.get(document.DocNum ?? 0);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a slot is known by its place
          <g key={at} transform={`translate(${Xpos} ${Ypos})`}>
            {picture && picture !== "none" && (
              <svg width={width} height={height} aria-hidden="true">
                <Picture key={document?.DocNum} picture={picture} slot={{ width, height }} document={document} />
              </svg>
            )}
            <rect width={width} height={height} className={styles.slot} strokeWidth={unit} />
            <rect
              width={22 * unit}
              height={18 * unit}
              x={4 * unit}
              y={4 * unit}
              rx={4 * unit}
              className={styles.badge}
            />
            <text x={15 * unit} y={17 * unit} fontSize={12 * unit} className={styles.number}>
              {at + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Picture({ picture, slot, document }: { picture: MountPicture; slot: Size; document: View["Document"] }) {
  const [address, setAddress] = useState<string>();
  useEffect(() => {
    const made = URL.createObjectURL(picture.file);
    setAddress(made);
    return () => URL.revokeObjectURL(made);
  }, [picture]);
  if (!address) return null;
  return (
    <image
      href={address}
      width={picture.width}
      height={picture.height}
      preserveAspectRatio="none"
      transform={`matrix(${placeInSlot(slot, picture, document).join(" ")})`}
    />
  );
}
