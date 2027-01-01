// SPDX-License-Identifier: AGPL-3.0-or-later
// For a form of another module in which somebody ticks several pictures of a patient, as they go with a procedure to its payer:
//
//     <Inside id="image-ticks" PatNum={912} chosenFor={{ For: "Procedure" }} ticked={[31, 30]} onTicked={setDocNums} />
//
// The pictures stand under their categories, newest first in each, with their day and teeth: each by itself, also one that is in a mount. Only the
// categories that the practice has chosen for claims are there, or all where it has chosen none; a picture that is ticked stays in any. After
// ClaimAttachPictures.cs. What is new in Imaging comes by itself.
import { useMemo, useState } from "react";
import { useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { Empty } from "../../../ui/States";
import { fileKindOf, type ImageRow } from "../answers";
import { categoriesOf, dayOf, type Lists } from "../categories";
import { nameOfRow } from "../changes/whole";
import type { ChosenFor } from "../ImagePicker";
import { PicturePreview } from "../ImagePicker";
import { NotHere } from "../Item";
import { RowPicture } from "../PictureStrip";
import { loadSmallOf } from "../pictures";
import { Query } from "../Query";
import { teethWords } from "../teeth";
import { WithLists } from "../WithLists";
import styles from "./image-ticks.module.css";

export interface ImageTicksProps {
  PatNum: number;
  chosenFor: ChosenFor;
  /** Their `DocNum`s, in the order in which they go along. */
  ticked: readonly number[];
  onTicked: (ticked: readonly number[]) => void;
  readOnly?: boolean;
}
declare module "../../../app/Inside" {
  interface InsideInputs {
    "image-ticks": ImageTicksProps;
  }
}

/** So many of a category stand there at first. */
const first = 24;

export default function ImageTicks(props: ImageTicksProps) {
  const { PatNum, chosenFor } = props;
  const inputs = { Path: { PatNum }, Query: chosenFor };
  return (
    <WithLists>
      {(lists) => (
        <Query key={JSON.stringify(inputs)} name="getImagesToChoose" inputs={inputs} patNum={PatNum}>
          {(answer) =>
            answer.PatNum === PatNum ? <Ticking {...props} rows={answer.Images} lists={lists} /> : <NotHere />
          }
        </Query>
      )}
    </WithLists>
  );
}

/** The categories that the practice has chosen for claims. None: all of them count. */
function useForClaims(): ReadonlySet<number> {
  const { lists } = useLists("ForkSettings");
  const value = lists?.ForkSettings.find((one) => one.SettingKey === "ClaimAttachImageCats")?.SettingValue ?? "";
  return useMemo(() => new Set(value.split(",").map(Number).filter(Boolean)), [value]);
}

function Ticking({
  PatNum,
  chosenFor,
  ticked,
  onTicked,
  readOnly,
  rows,
  lists,
}: ImageTicksProps & { rows: readonly ImageRow[]; lists: Lists }) {
  const forClaims = useForClaims();
  /** Those that were ticked when it opened stay in view, whatever their category. */
  const [begun] = useState(() => new Set(ticked));
  const pictures = useMemo(() => rows.filter((row) => row.DocNum && fileKindOf(row) === "picture"), [rows]);
  const categories = useMemo(() => {
    const shown = pictures.filter(
      (row) => forClaims.size === 0 || forClaims.has(row.DocCategory ?? 0) || begun.has(row.DocNum ?? 0),
    );
    return categoriesOf(shown, { ...lists, isNewestFirst: true }).filter((one) => one.rows.length > 0);
  }, [pictures, lists, forClaims, begun]);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const [large, setLarge] = useState<number | null>(null);
  const reason = { ...chosenFor, PatNum };
  const shown = pictures.find((row) => row.DocNum === (large ?? ticked[0]));
  const gone = ticked.filter((one) => !rows.some((row) => row.DocNum === one));

  return (
    <div className={styles.whole}>
      {categories.length === 0 && (
        <Empty title="This patient has no pictures in the categories that are chosen for claims">
          <p>A picture that is taken or imported in Imaging comes here by itself.</p>
        </Empty>
      )}
      {categories.map(({ number, name, rows: own }) => {
        const isOpen = open.has(number);
        // A ticked one is never behind the button.
        const seen = isOpen ? own : own.filter((row, at) => at < first || ticked.includes(row.DocNum ?? 0));
        return (
          <fieldset key={number} className={styles.category}>
            <legend>{name}</legend>
            <div className={styles.pictures}>
              {seen.map((row) => {
                const DocNum = row.DocNum ?? 0;
                const teeth = teethWords(row.ToothNumbers, lists.toothNumbers) || row.Description;
                return (
                  <label
                    key={DocNum}
                    className={styles.one}
                    data-ticked={ticked.includes(DocNum)}
                    data-large={shown?.DocNum === DocNum}
                    onPointerEnter={(event) => event.pointerType === "mouse" && setLarge(DocNum)}
                  >
                    <RowPicture row={row} loadPicture={(one, signal) => loadSmallOf(one, signal, reason)} />
                    <span className={styles.words}>
                      <input
                        type="checkbox"
                        checked={ticked.includes(DocNum)}
                        disabled={readOnly}
                        onFocus={() => setLarge(DocNum)}
                        onChange={(event) => {
                          setLarge(DocNum);
                          onTicked(event.target.checked ? [...ticked, DocNum] : ticked.filter((one) => one !== DocNum));
                        }}
                      />
                      <span>
                        {shortDate(dayOf(row))}
                        {teeth && <span className={styles.teeth}>{teeth}</span>}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {seen.length < own.length && (
              <Button kind="subtle" onPress={() => setOpen(new Set([...open, number]))}>
                {`Show all ${own.length} of ${name}`}
              </Button>
            )}
          </fieldset>
        );
      })}
      {gone.length > 0 && (
        <p className={styles.gone}>
          {gone.length === 1
            ? "One chosen picture isn't among the patient's images any more."
            : `${gone.length} chosen pictures aren't among the patient's images any more.`}
          <Button
            {...(readOnly && { why: "You may look at them only." })}
            onPress={() => onTicked(ticked.filter((one) => !gone.includes(one)))}
          >
            Take off
          </Button>
        </p>
      )}
      {shown && (
        <figure className={styles.large}>
          <PicturePreview key={shown.DocNum} row={shown} PatNum={PatNum} reason={reason} />
          <figcaption>{[nameOfRow(shown), shortDate(dayOf(shown))].filter(Boolean).join(" · ")}</figcaption>
        </figure>
      )}
    </div>
  );
}
