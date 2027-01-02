// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Layout of one mount, in place of the page's list and mount: its size, its slots and its texts, drawn and in numbers, and one Save for all
// (docs/pages/mount.md). After the Windows app's FrmMountLayoutEdit.xaml.cs, FrmMountItemEdit.xaml.cs and MountSaves.cs (MountLayoutDraft).
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { Fields } from "../../../ui/Field";
import { Failed, Loading } from "../../../ui/States";
import { toEditMount } from "../changes/rights";
import { listOf, viewOf } from "../changes/shown";
import { shownText } from "../drawing/masks";
import { useHidden } from "../drawing/useHidden";
import { NotHere } from "../Item";
import { numberingOf, teethWords } from "../teeth";
import styles from "./EditLayout.module.css";
import { LayoutSheet } from "./LayoutSheet";
import { NumberField, SlotPart } from "./SlotPart";
import {
  bodyOf,
  faultOf,
  hiddenFieldFault,
  isOutside,
  isText,
  type Layout,
  LIMITS,
  layoutOf,
  nameOf,
  type Slot,
  withNew,
  withOrder,
  withStep,
} from "./slots";

interface EditLayoutProps {
  patNum: number;
  mountNum: number;
  /** The slot or text to begin with. */
  begin: number | undefined;
  /** The practice's numbering. */
  toothNumbers: number;
  onClose: () => void;
}

export function EditLayout(props: EditLayoutProps) {
  const { patNum, mountNum, onClose } = props;
  const inputs = { Path: { MountNum: mountNum } };
  const shown = { PatNums: [patNum] };
  // The first says what is saved, the second which slots have an image.
  const whole = useApi("getMountWhole", inputs, { shown });
  const view = useApi("getMountView", inputs, { shown });
  const [round, setRound] = useState(0);
  const error = whole.error ?? view.error;
  if (!whole.data || !view.data)
    return (
      <div className={styles.editor}>
        {error ? (
          <Failed title={troubleOf(error).title} onRetry={() => void Promise.all([whole.refetch(), view.refetch()])}>
            {troubleOf(error).text}
          </Failed>
        ) : (
          <Loading />
        )}
        {error && (
          <div className={styles.line}>
            <Button onPress={onClose}>Close</Button>
          </div>
        )}
      </div>
    );
  if (whole.data.data.PatNum !== patNum || view.data.data.Mount.PatNum !== patNum) return <NotHere />;
  return (
    <Editor
      key={round}
      {...props}
      whole={whole.data.data}
      etag={whole.data.etag}
      view={view.data.data}
      onAgain={() => void whole.refetch().then(() => setRound(round + 1))}
    />
  );
}

function Editor({
  patNum,
  mountNum,
  begin,
  toothNumbers,
  onClose,
  whole,
  etag: firstEtag,
  view,
  onAgain,
}: EditLayoutProps & {
  whole: Schemas["MountWhole"];
  etag: string | null;
  view: Schemas["MountView"];
  /** From what is stored now. */
  onAgain: () => void;
}) {
  // What somebody else saves meanwhile comes as a refusal, and not under one's hands.
  const [stored] = useState(() => layoutOf(whole));
  const [etag] = useState(firstEtag);
  const [layout, setLayout] = useState<Layout>(stored);
  const [chosen, setChosen] = useState<number | null>(() =>
    stored.slots.some(({ key }) => key === begin) ? (begin ?? null) : null,
  );
  const [clicked, setClicked] = useState<readonly number[] | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const { save, isSaving } = useSave("saveMount");
  const { missing } = useRights();
  const { mayLeave } = useSidePanel();
  const hidden = useHidden();
  const ask = useAsk();
  const tell = useTell();
  const isChanged = JSON.stringify(layout) !== JSON.stringify(stored);
  useUnsaved(isChanged);
  // Something else may stand above it on the page.
  const box = useRef<HTMLElement>(null);
  // In braces: in newer browsers it answers with a promise, which an effect must not give back
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: "start" });
  }, []);

  const documents = view.Documents.map(({ Document }) => Document);
  const blocked = toEditMount(missing, view.Mount, documents);
  const hasImage = (slot: Slot) => slot.key > 0 && documents.some(({ MountItemNum }) => MountItemNum === slot.key);
  const shown = (text: string) => shownText(text, hidden);
  const { slots } = layout;
  const numbered = slots.filter((one) => !isText(one));
  const now = slots.find(({ key }) => key === chosen);

  const put = (change: Partial<Layout>) => {
    setLayout((old) => ({ ...old, ...change }));
    setFault(null);
  };
  const putSlot = (slot: Slot) =>
    setLayout((old) => ({ ...old, slots: old.slots.map((one) => (one.key === slot.key ? slot : one)) }));
  /** What was written there before may stay. */
  const textFault = (slot: Slot) =>
    stored.slots.find(({ key }) => key === slot.key)?.TextShowing === slot.TextShowing
      ? null
      : hiddenFieldFault(slot.TextShowing, hidden);

  const choose = (key: number) => {
    if (!clicked) return setChosen(key);
    if (clicked.includes(key)) return;
    const next = [...clicked, key];
    if (next.length < numbered.length) return setClicked(next);
    put({ slots: withOrder(slots, next) });
    setClicked(null);
  };
  const reorder = async () => {
    if (clicked) {
      put({ slots: withOrder(slots, clicked) });
      return setClicked(null);
    }
    const text = "All orders will now be cleared. Then click the slots in the order in which the images are taken.";
    if (!(await ask({ title: "Reorder all?", text, yes: "Reorder All" }))) return;
    setChosen(null);
    setClicked([]);
  };
  const remove = async (slot: Slot) => {
    const name = nameOf(slots, slot, shown);
    const text = `${name} goes when you save the layout.`;
    if (!(await ask({ title: "Delete?", text, yes: "Delete", isDanger: true }))) return;
    put({ slots: slots.filter((one) => one.key !== slot.key) });
    setChosen(null);
  };
  const store = async () => {
    setError(null);
    const wrong = faultOf(layout, stored, shown) ?? slots.map(textFault).find(Boolean) ?? null;
    setFault(wrong);
    if (wrong) return;
    if (!isChanged) return onClose();
    const saved = await save(
      { Body: bodyOf(mountNum, layout) },
      { etag, screens: [viewOf({ patNum, mountNum }), listOf(patNum)] },
    );
    if (!saved.ok) return setError(saved.error);
    tell({ kind: "done", text: "The layout was saved" });
    onClose();
  };

  const trouble = error ? troubleOf(error) : null;
  const isOld = error instanceof ApiError && error.status === 412;
  const isAnyOutside = slots.some((slot) => isOutside(slot, layout));
  return (
    <section ref={box} className={styles.editor} aria-label="Edit Mount Layout">
      <header className={styles.head}>
        <h2>Edit Mount Layout</h2>
        <p className={styles.about}>{whole.Description}</p>
        <div className={styles.line}>
          <Button
            icon="add"
            why={clicked ? "Press Stop first." : undefined}
            onPress={() => {
              const { layout: next, key } = withNew(layout);
              put(next);
              setChosen(key);
            }}
          >
            Add Item
          </Button>
          <Button onPress={() => void mayLeave().then((may) => may && onClose())}>Cancel</Button>
          <Button
            kind="primary"
            busy={isSaving}
            {...(clicked ? { why: "Press Stop first." } : blocked)}
            onPress={() => void store()}
          >
            Save
          </Button>
        </div>
      </header>
      {(fault || trouble) && (
        <Bar kind="danger">
          {trouble && <strong>{trouble.title}.</strong>}{" "}
          {fault ??
            (isOld
              ? "Somebody has changed this mount meanwhile, so nothing was saved. What you changed is still here."
              : trouble?.text)}{" "}
          {isOld && (
            <Button kind="link" onPress={onAgain}>
              Begin again from what is stored now
            </Button>
          )}
        </Bar>
      )}
      <div className={styles.parts}>
        <div className={styles.middle}>
          <LayoutSheet
            layout={layout}
            colors={{
              ColorBack: whole.ColorBack ?? 0,
              ColorFore: whole.ColorFore ?? 0,
              ColorTextBack: whole.ColorTextBack ?? 0,
            }}
            {...{ chosen, clicked, hasImage, shown }}
            teethWords={(stored) => teethWords(stored, toothNumbers)}
            onChoose={choose}
            onChange={(slot) => {
              putSlot(slot);
              setFault(null);
            }}
          />
          <p className={styles.note} role="status">
            {clicked
              ? `Click the slot that is number ${clicked.length + 1} of ${numbered.length}.`
              : isAnyOutside
                ? "Warning! At least one item is not showing because it's outside the bounds of the mount. Consider enlarging your mount to find it."
                : "Drag a slot, or its lower right corner. The arrow keys move the chosen one by one pixel, with Shift by 50."}
          </p>
        </div>
        <div className={styles.side}>
          {now && !clicked && (
            <SlotPart
              key={now.key}
              slot={now}
              name={isText(now) ? "Text" : nameOf(slots, now, shown)}
              hasImage={hasImage(now)}
              shown={shown(now.TextShowing)}
              textFault={textFault(now)}
              numbering={numberingOf(toothNumbers)}
              onChange={(change) => {
                putSlot({ ...now, ...change });
                setFault(null);
              }}
              onDelete={() => void remove(now)}
            />
          )}
          <Card title="Item Order" level={3}>
            {now && !isText(now) && !clicked && (
              <div className={styles.line}>
                <Button onPress={() => put({ slots: withStep(slots, now.key, -1) })}>Up (lower #)</Button>
                <Button onPress={() => put({ slots: withStep(slots, now.key, 1) })}>Down (higher #)</Button>
              </div>
            )}
            <div className={styles.line}>
              <Button
                why={numbered.length < 2 ? "There are no two slots to put in order." : undefined}
                onPress={() => void reorder()}
              >
                {clicked ? "Stop" : "Reorder All"}
              </Button>
            </div>
            <p className={styles.note}>
              {clicked
                ? "Press the button again to stop reordering. The slots that weren't clicked keep their order behind the others."
                : "This lets you reorder all items by clicking through them in sequence."}
            </p>
          </Card>
          <Card title="Mount" level={3}>
            <Fields>
              <NumberField
                label="Mount Width"
                value={layout.Width}
                limits={LIMITS.MountWidth}
                onChange={(Width) => put({ Width })}
              />
              <NumberField
                label="Mount Height"
                value={layout.Height}
                limits={LIMITS.MountHeight}
                onChange={(Height) => put({ Height })}
              />
            </Fields>
          </Card>
        </div>
      </div>
    </section>
  );
}
