// SPDX-License-Identifier: AGPL-3.0-or-later
// An image of the list into a slot of the mount that is open, without dragging: for the keyboard and for a finger.
import { useMemo, useState } from "react";
import { useSidePanel } from "../../app/panel";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import { Empty } from "../../ui/States";
import { type ImageRow, keyOf } from "./answers";
import { categoriesOf, type Lists } from "./categories";
import styles from "./PutInSlot.module.css";
import { Query } from "./Query";
import { type Chosen, Selector } from "./Selector";
import { useSmallPictures } from "./small";
import { fitsInSlot } from "./useListDrag";
import { WithLists } from "./WithLists";

interface PutInSlotProps {
  patNum: number;
  /** "slot 3" */
  place: string;
  isTaken: boolean;
  onPut: (row: ImageRow) => void;
}

export function PutInSlot(props: PutInSlotProps) {
  const inputs = { Path: { PatNum: props.patNum }, Query: { Parts: ["List" as const] } };
  return (
    <WithLists>
      {(lists) => (
        <Query name="getImagesModule" inputs={inputs} patNum={props.patNum}>
          {({ Images = [] }) => <Choice {...props} rows={Images} lists={lists} />}
        </Query>
      )}
    </WithLists>
  );
}

function Choice({
  patNum,
  place,
  isTaken,
  onPut,
  rows,
  lists,
}: PutInSlotProps & { rows: readonly ImageRow[]; lists: Lists }) {
  const { close } = useSidePanel();
  const loadSmall = useSmallPictures(patNum);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [closed, setClosed] = useState<ReadonlySet<number>>(new Set());
  const categories = useMemo(
    () => categoriesOf(rows.filter(fitsInSlot), lists).filter((one) => one.rows.length > 0),
    [rows, lists],
  );
  const row = chosen && "item" in chosen ? rows.find((one) => keyOf(one) === chosen.item) : undefined;
  const put = (one: ImageRow) => {
    close();
    onPut(one);
  };
  return (
    <Panel
      title={`Put an image into ${place}`}
      about={isTaken ? "The image that is there goes to the unmounted images." : undefined}
      onClose={close}
      buttons={
        <>
          <Button
            kind="primary"
            why={row ? undefined : "Choose an image in the list first."}
            onPress={() => row && put(row)}
          >
            {`Put into ${place}`}
          </Button>
          <Button onPress={close}>Cancel</Button>
        </>
      }
    >
      {categories.length === 0 ? (
        <Empty title="No image fits">
          <p>Images, photos and scanned pages that are in no mount can go into a slot. This patient has none.</p>
        </Empty>
      ) : (
        <div className={styles.list}>
          <Selector
            categories={categories}
            opened={new Set(categories.map((one) => one.number).filter((one) => !closed.has(one)))}
            onOpened={(number, isOpen) => {
              const next = new Set(closed);
              if (isOpen) next.delete(number);
              else next.add(number);
              setClosed(next);
            }}
            chosen={chosen}
            onChoose={setChosen}
            onOpen={put}
            loadPicture={loadSmall}
          />
        </div>
      )}
    </Panel>
  );
}
