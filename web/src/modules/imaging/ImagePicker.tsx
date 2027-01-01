// SPDX-License-Identifier: AGPL-3.0-or-later
// One image or mount of a patient, for something outside of Imaging: a sheet, an e-mail, a task. The list with the chosen one beside it. After
// FormImagePickerPatient.cs and ImagePickerReads.cs. It saves nothing and tells only what was chosen.
import { useMemo, useRef, useState } from "react";
import { ask } from "../../api/client";
import type { Operations, Schemas } from "../../api/types";
import { useFile } from "../../app/files";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { PdfViewer } from "../../ui/PdfViewer";
import { Empty, Failed, Loading } from "../../ui/States";
import { fileKindOf, type ImageRow, keyOf, kindOf } from "./answers";
import { categoriesOf, type Lists } from "./categories";
import type { ShownLayers } from "./changes/layers";
import { nameOfRow } from "./changes/whole";
import { type Hidden, shownDrawing, shownSlotText } from "./drawing/masks";
import { drawnOnItself, drawnOnMount, type ShownDrawing } from "./drawing/shownHere";
import { useHidden } from "./drawing/useHidden";
import { useUsualLayers } from "./drawing/useLayers";
import styles from "./ImagePicker.module.css";
import { NotHere } from "./Item";
import { asShown, isUnreadable } from "./out/asShown";
import { loadSmallOf } from "./pictures";
import { Query } from "./Query";
import { type Chosen, Selector } from "./Selector";
import { useAddress } from "./Still";
import { useLoaded } from "./useLoaded";
import { WithLists } from "./WithLists";

/** What the image is for. The API decides by it who may choose, and which images there are (`getImagesToChoose`). */
export type ChosenFor = Operations["getImagesToChoose"]["Query"];
export type Picked = { DocNum: number } | { MountNum: number };

export interface ImagePickerProps {
  PatNum: number;
  chosenFor: ChosenFor;
  /** What is there now. */
  now?: Picked | undefined;
  /** Why this one can't be taken: "A mount can't be attached to a task." It stays in the list. */
  whyNot?: (row: Schemas["ImagesModuleRow"]) => string | undefined;
  /** With its row, for its category, name and day. */
  onPick: (picked: Picked, row: Schemas["ImagesModuleRow"]) => void;
  onCancel: () => void;
}

export function ImagePicker(props: ImagePickerProps) {
  const { PatNum, chosenFor } = props;
  const inputs = { Path: { PatNum }, Query: chosenFor };
  return (
    <WithLists>
      {(lists) => (
        <Query key={JSON.stringify(inputs)} name="getImagesToChoose" inputs={inputs} patNum={PatNum}>
          {(answer) =>
            answer.PatNum === PatNum ? <Picking {...props} rows={answer.Images} lists={lists} /> : <NotHere />
          }
        </Query>
      )}
    </WithLists>
  );
}

/** With `Claim` and the like each image of a mount is a row of its own, beside the mount. */
const pickedOf = ({ DocNum, MountNum }: ImageRow): Picked | null =>
  MountNum !== undefined ? { MountNum } : DocNum !== undefined ? { DocNum } : null;

function Picking({
  PatNum,
  chosenFor,
  now,
  whyNot,
  onPick,
  onCancel,
  rows,
  lists,
}: ImagePickerProps & { rows: readonly ImageRow[]; lists: Lists }) {
  const tell = useTell();
  const categories = useMemo(() => categoriesOf(rows, lists), [rows, lists]);
  const first = now && keyOf(now);
  const [chosen, setChosen] = useState<Chosen | null>(first ? { item: first } : null);
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => {
    const holding = categories.find((one) => one.rows.some((row) => keyOf(row) === first));
    return new Set([...lists.opened, ...(holding ? [holding.number] : [])]);
  });
  const reason = { ...chosenFor, PatNum };
  const reasonNow = useRef(reason);
  reasonNow.current = reason;
  const row = chosen && "item" in chosen ? rows.find((one) => keyOf(one) === chosen.item) : undefined;
  const why = row ? whyNot?.(row) : "Choose an image in the list first.";
  const take = (one: ImageRow) => {
    const not = whyNot?.(one);
    const picked = pickedOf(one);
    if (not) tell({ kind: "warning", text: not });
    else if (picked) onPick(picked, one);
  };
  if (rows.length === 0)
    return (
      <div className={styles.picker}>
        <Empty title="This patient has no images" />
        <div className={styles.buttons}>
          <Button onPress={onCancel}>Cancel</Button>
        </div>
      </div>
    );
  return (
    <div className={styles.picker}>
      <div className={styles.both}>
        <div className={styles.list}>
          <Selector
            categories={categories}
            opened={opened}
            onOpened={(number, isOpen) => {
              const next = new Set(opened);
              if (isOpen) next.add(number);
              else next.delete(number);
              setOpened(next);
            }}
            chosen={chosen}
            onChoose={setChosen}
            onOpen={take}
            loadPicture={(one, signal) =>
              one.HasSmallPicture === false ? Promise.resolve(null) : loadSmallOf(one, signal, reasonNow.current)
            }
          />
        </div>
        <div className={styles.shown}>
          {row ? (
            <Preview key={keyOf(row)} row={row} PatNum={PatNum} reason={reason} />
          ) : chosen && "item" in chosen ? (
            <NotHere />
          ) : (
            <Empty title="Choose an image" />
          )}
        </div>
      </div>
      <div className={styles.buttons}>
        <Button kind="primary" why={why} onPress={() => row && take(row)}>
          Choose
        </Button>
        <Button onPress={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

// ---- The chosen one, so that nobody takes another one by its name -----------------------------------------------------------------------

export interface PreviewProps {
  row: ImageRow;
  PatNum: number;
  reason: ChosenFor & { PatNum: number };
}

/** One of the patient's, as it shows in Imaging. */
export function Preview(props: PreviewProps) {
  const { row } = props;
  const kind = row.MountNum === undefined ? fileKindOf(row) : "picture";
  if (kind === "picture") return <PicturePreview {...props} />;
  if (kind === "pdf") return <PdfPreview {...props} />;
  return (
    <Empty title={nameOfRow(row)}>
      <p>{`${kindOf(row)}. It can't be shown here.`}</p>
    </Empty>
  );
}

/** Enough for the place beside the list. */
const LONGEST = 1000;

/** As it shows in Imaging: turned, cropped, with its brightness, and with the masks that this person sees there. */
async function drawn(
  { row, PatNum, reason }: PreviewProps,
  { hidden, layers }: { hidden: Hidden; layers: ShownLayers },
  signal: AbortSignal,
): Promise<Blob> {
  const masked = (all: ShownDrawing[]) => all.map((one) => ({ ...one, drawing: shownDrawing(one.drawing, hidden) }));
  const asking = { signal, reason };
  const how = { longest: LONGEST, asking };
  if (row.MountNum !== undefined) {
    const inputs = { Path: { MountNum: row.MountNum }, Query: reason };
    const { data } = await ask("getMountView", inputs, { signal });
    const Items = data.Items.map((one) => ({ ...one, TextFilled: shownSlotText(one, hidden) }));
    const mount = { ...data, Items };
    return (
      await asShown({ is: "mount", mount }, PatNum, { ...how, drawn: () => masked(drawnOnMount(mount, layers)) })
    ).sheet.toFile("image/png");
  }
  const { data } = await ask("getDocumentView", { Path: { DocNum: row.DocNum ?? 0 }, Query: reason }, { signal });
  return (
    await asShown({ is: "image", document: data.Document }, PatNum, {
      ...how,
      drawn: () => masked(drawnOnItself(data, layers)),
    })
  ).sheet.toFile("image/png");
}

export function PicturePreview(props: PreviewProps) {
  // Anew when the list says that it has changed.
  const hidden = useHidden();
  const layers = useUsualLayers();
  const version = [props.row.SmallPictureVersion, hidden.birthdate, hidden.ssn, layers.fontSize, ...layers.off].join();
  const state = useLoaded((signal) => drawn(props, { hidden, layers }, signal), version);
  if (state.is === "waiting") return <Loading />;
  if (state.is === "here") return <Drawn file={state.value} name={nameOfRow(props.row)} />;
  const { title, text, request } = troubleOf(state.error);
  if (isUnreadable(state.error))
    return (
      <Empty title={nameOfRow(props.row)}>
        <p>This image can't be shown.</p>
      </Empty>
    );
  return (
    <Failed title={title} request={request} onRetry={state.again}>
      <p>{text}</p>
    </Failed>
  );
}

function Drawn({ file, name }: { file: Blob; name: string }) {
  const address = useAddress(file);
  // Dragged to the desktop it would be a file there, without the permission and the line in the log that Export needs.
  return address && <img className={styles.picture} src={address} alt={name} draggable={false} />;
}

function PdfPreview({ row, reason }: PreviewProps) {
  const { file, error, retry } = useFile("getDocumentFile", { Path: { DocNum: row.DocNum ?? 0 }, Query: reason });
  if (file) return <PdfViewer title={nameOfRow(row)} file={file} />;
  if (!error) return <Loading />;
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={retry}>
      <p>{text}</p>
    </Failed>
  );
}
