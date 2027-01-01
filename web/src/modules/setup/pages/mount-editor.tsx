// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Mount Def (FormMountDefEdit.cs): the layout of one mount, drawn and in numbers, saved as a whole.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ask as askApi } from "../../../api/client";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { defsOf, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { numberingOf } from "../../../app/teeth";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { ColorField } from "../../../ui/ColorField";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, SwitchField, TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { fromField, toField } from "../colors";
import { type Asked, GeneratePanel, holds } from "../imaging/GeneratePanel";
import {
  bodyOf,
  fresh,
  generate,
  isClear,
  isMixed,
  isOutside,
  isText,
  type Layout,
  layoutFault,
  layoutOf,
  type Slot,
  scaleOf,
  scaleTo,
  transparent,
  withHolds,
  withNew,
  withOrder,
  withStep,
} from "../imaging/layouts";
import styles from "../imaging/Mounts.module.css";
import { SlotCard } from "../imaging/SlotCard";
import { Stage } from "../imaging/Stage";

const list = "/setup/imaging/mounts";

export default function MountEditor({ number }: PageProps) {
  const key = number || null;
  const answer = useApi(
    "getMountDefWhole",
    { Path: { MountDefNum: key ?? 0 } },
    { isOn: key !== null, old: { types: ["mountdef.*"] } },
  );
  if (answer.error)
    return (
      <div className={styles.editor}>
        <PageHead title="Edit Mount Def" about={<Link to={list}>Mount Definitions</Link>} />
        <p role="alert">{faultText(answer.error)}</p>
      </div>
    );
  if (key !== null && !answer.data) return <Loading />;
  const first = answer.data ? layoutOf(answer.data.data) : fresh;
  return <Editor key={key ?? 0} mount={key} first={first} firstEtag={answer.data?.etag ?? null} />;
}

function Editor({ mount, first, firstEtag }: { mount: number | null; first: Layout; firstEtag: string | null }) {
  const { lists } = useLists("Defs", "Prefs");
  // What somebody else saves meanwhile comes as a refusal, and not under one's hands.
  const [start] = useState(first);
  const [etag] = useState(firstEtag);
  const [layout, setLayout] = useState(first);
  const [chosen, setChosen] = useState<number | null>(null);
  const [clicked, setClicked] = useState<readonly number[] | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const [teethFault, setTeethFault] = useState<string | null>(null);
  const [isMade, setMade] = useState(mount !== null);
  const [isGone, setGone] = useState(false);
  const { save, isSaving } = useSave("saveMountDef");
  const erase = useSave("deleteMountDef");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { history } = useRouter();
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const allowed = missing("Setup");
  const readOnly = !may("Setup");
  const isChanged = !isGone && JSON.stringify(layout) !== JSON.stringify(start);
  useUnsaved(isChanged);
  // Only once that is known there is nothing to ask about.
  useEffect(() => {
    if (isGone) history.push(list);
  }, [isGone, history]);

  const categories = defsOf(lists?.Defs ?? [], "ImageCats", { withHidden: true });
  const categoryOf = (name: string) => categories.find((one) => !one.IsHidden && one.ItemName === name)?.DefNum ?? null;
  const put = (change: Partial<Layout>) => {
    setLayout({ ...layout, ...change });
    setFault(null);
  };
  const putSlot = (slot: Slot) => put({ slots: layout.slots.map((one) => (one.key === slot.key ? slot : one)) });
  const now = layout.slots.find(({ key }) => key === chosen);
  const places = layout.slots.filter((one) => !isText(one));

  const generateAsked = (asked: Asked) => {
    setLayout((old) => generate(old, asked, mount === null, categoryOf));
    setMade(true);
    setChosen(null);
    setTeethFault(null);
    close();
  };
  const startGenerate = () =>
    void open(
      <GeneratePanel
        key="generate"
        isPhoto={isMade ? layout.isPhoto : null}
        onGenerate={generateAsked}
        onClose={close}
      />,
    );
  const choose = (key: number | null) => {
    if (!clicked) {
      if (key !== chosen) setTeethFault(null);
      return setChosen(key);
    }
    if (key === null) return;
    const next = [...clicked, key];
    if (next.length < places.length) return setClicked(next);
    put({ slots: withOrder(layout.slots, next) });
    setClicked(null);
  };
  const reorder = async () => {
    if (clicked) {
      put({ slots: withOrder(layout.slots, clicked) });
      return setClicked(null);
    }
    const text = "All numbers are taken away. Then click the places in the order in which the pictures are taken.";
    if (!(await ask({ title: "Reorder all?", text, yes: "Reorder" }))) return;
    setChosen(null);
    setClicked([]);
  };
  const setHolds = async (isPhoto: boolean) => {
    const text = isPhoto
      ? "Every slot of this mount becomes an intraoral photo slot. You can change each one to extraoral. Continue?"
      : "Every slot of this mount becomes an X-ray slot. Photo settings of the slots (kind, mirror) are dropped. Continue?";
    if (!(await ask({ title: "Change what it holds?", text, yes: "Continue", isCareful: true }))) return;
    setLayout(withHolds(layout, isPhoto));
  };
  const store = async () => {
    const wrong = teethFault ?? layoutFault(layout);
    setFault(wrong);
    if (wrong) return;
    const saved = await save({ Body: bodyOf(layout, mount) }, { etag });
    again("MountDefs", "MountItemDefs", "MountItemDefGuides");
    if (!saved.ok) return setFault(faultText(saved.error));
    if (categories.find(({ DefNum }) => DefNum === layout.DefaultCat)?.IsHidden)
      tell({
        kind: "warning",
        text: "This mount's default image category is hidden. Mounts with this category will be hidden.",
      });
    setGone(true);
  };
  const remove = async () => {
    if (mount === null) return setGone(true);
    const text = "The mounts of patients that were made from it stay.";
    if (!(await ask({ title: "Delete mount?", text, yes: "Delete", isDanger: true }))) return;
    const Path = { MountDefNum: mount };
    try {
      const { etag: newest } = await askApi("getMountDefWhole", { Path });
      const saved = await erase.save({ Path }, { etag: newest });
      again("MountDefs", "MountItemDefs", "MountItemDefGuides");
      if (!saved.ok) return setFault(faultText(saved.error));
      setGone(true);
    } catch (wrong) {
      setFault(faultText(wrong));
    }
  };
  const numbering = numberingOf(prefOf(lists?.Prefs ?? [], "UseInternationalToothNumbers"));
  const why = readOnly ? "You may look at it only." : undefined;
  return (
    <div className={styles.editor}>
      <PageHead
        title="Edit Mount Def"
        about={
          <>
            <Link to={list}>Mount Definitions</Link>
            {` > ${start.Description}`}
          </>
        }
        actions={
          <>
            <Button {...allowed} onPress={startGenerate}>
              Generate
            </Button>
            <Button
              icon="add"
              {...allowed}
              onPress={() => {
                const { layout: next, key } = withNew(layout);
                setLayout(next);
                setMade(true);
                setChosen(key);
              }}
            >
              Add Item
            </Button>
            <Button kind="primary" busy={isSaving} {...allowed} onPress={() => void store()}>
              Save
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              iconAfter={undefined}
              entries={[
                { text: "Cancel", note: "Nothing is saved", onSelect: () => setGone(true) },
                { text: "Delete", isDanger: true, ...allowed, onSelect: () => void remove() },
              ]}
            >
              More for this mount
            </MenuButton>
          </>
        }
      />
      {fault && <p role="alert">{fault}</p>}
      {isMixed(start) && (
        <p>
          This mount mixes X-ray slots and photo slots. A mount now holds one or the other. It is shown as Photos;
          choose what it holds, and every slot is set to that when you save.
        </p>
      )}
      <div className={styles.cards}>
        <Settings {...{ layout, categories, put, why, readOnly }} onHolds={(isPhoto) => void setHolds(isPhoto)} />
        <section className={styles.middle} aria-label="Layout">
          {isMade ? (
            <Stage
              layout={layout}
              chosen={chosen}
              clicked={clicked}
              readOnly={readOnly}
              onChoose={choose}
              onChange={putSlot}
            />
          ) : (
            <div className={styles.begin}>
              <p>Begin with a layout that the program makes, and change it.</p>
              <Button kind="primary" {...allowed} onPress={startGenerate}>
                Generate Mount
              </Button>
            </div>
          )}
          <p className={styles.note} role="status">
            {clicked
              ? `Click place ${clicked.length + 1} of ${places.length}.`
              : layout.slots.some((slot) => isOutside(slot, layout))
                ? "Warning! At least one item is not showing because it's outside the bounds of the mount."
                : isMade && "Drag a place or its corner. The arrow keys move the chosen one, with Shift by more."}
          </p>
        </section>
        <div className={styles.stack}>
          {now && !clicked && (
            <SlotCard
              key={now.key}
              {...{ layout, numbering, readOnly }}
              slot={now}
              onChange={putSlot}
              onFault={setTeethFault}
              onRemove={() => {
                put({ slots: layout.slots.filter((one) => one !== now) });
                setChosen(null);
                setTeethFault(null);
              }}
            />
          )}
          {places.length > 1 && !readOnly && (
            <Card title="Item Order" level={2}>
              {now && !isText(now) && !clicked && (
                <div className={styles.line}>
                  <Button onPress={() => put({ slots: withStep(layout.slots, now.key, -1) })}>Lower</Button>
                  <Button onPress={() => put({ slots: withStep(layout.slots, now.key, 1) })}>Higher</Button>
                </div>
              )}
              <div>
                <Button onPress={() => void reorder()}>{clicked ? "Stop" : "Reorder All"}</Button>
              </div>
              <p className={styles.note}>Reorder All: click through the places in the order of taking.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Settings({
  layout,
  categories,
  put,
  why,
  readOnly,
  onHolds,
}: {
  layout: Layout;
  categories: readonly { DefNum: number; ItemName: string; IsHidden: boolean }[];
  put: (change: Partial<Layout>) => void;
  why: string | undefined;
  readOnly: boolean;
  onHolds: (isPhoto: boolean) => void;
}) {
  const { scale, decimals, units } = scaleOf(layout.ScaleValue);
  const [typed, setTyped] = useState({ scale: String(scale || ""), decimals: String(decimals || ""), units });
  const number = (name: "Width" | "Height") => (
    <TextField
      label={name}
      inputMode="numeric"
      letters={6}
      readOnly={readOnly}
      value={String(layout[name] || "")}
      onChange={(text) => put({ [name]: Number(text.replace(/\D/g, "")) })}
    />
  );
  const color = (name: "ColorBack" | "ColorFore" | "ColorTextBack", label: string) => (
    <ColorField
      label={label}
      readOnly={readOnly}
      value={toField(layout[name])}
      onChange={(value) => put({ [name]: fromField(value) })}
    />
  );
  const setScale = (change: Partial<typeof typed>) => {
    const next = { ...typed, ...change };
    setTyped(next);
    put({ ScaleValue: scaleTo(next.scale, next.decimals, next.units.replaceAll(" ", "")) });
  };
  return (
    <Card title="Mount" level={2}>
      <TextField
        label="Descript"
        required
        maxLength={255}
        readOnly={readOnly}
        value={layout.Description}
        onChange={(Description) => put({ Description })}
      />
      <ChoiceField
        label="Mount holds"
        value={layout.isPhoto ? 1 : 0}
        readOnly={readOnly}
        choices={holds}
        onChange={(value) => onHolds(value === 1)}
      />
      <ChoiceField
        label="Default Cat"
        value={layout.DefaultCat ?? 0}
        readOnly={readOnly}
        choices={[
          { value: 0, text: "None" },
          ...categories
            .filter((one) => !one.IsHidden || one.DefNum === layout.DefaultCat)
            .map((one) => ({ value: one.DefNum, text: one.IsHidden ? `${one.ItemName} (hidden)` : one.ItemName })),
        ]}
        onChange={(value) => put({ DefaultCat: value || null })}
      />
      <div className={styles.pair}>
        {number("Width")}
        {number("Height")}
      </div>
      {color("ColorBack", "Background Color")}
      {color("ColorFore", "Text and Line Color")}
      <SwitchField
        label="Text BackG Transparent"
        checked={isClear(layout.ColorTextBack)}
        why={why}
        onChange={(isOn) => put({ ColorTextBack: isOn ? transparent : layout.ColorBack })}
      />
      {!isClear(layout.ColorTextBack) && color("ColorTextBack", "Text Background Color")}
      <SwitchField
        label="Flip on Acquire"
        checked={layout.FlipOnAcquire}
        why={why}
        onChange={(FlipOnAcquire) => put({ FlipOnAcquire })}
      />
      <SwitchField
        label="Use Adj Mode After Series"
        checked={layout.AdjModeAfterSeries}
        why={why}
        onChange={(AdjModeAfterSeries) => put({ AdjModeAfterSeries })}
      />
      <h3>Measurement Scale</h3>
      <TextField
        label="Scale, pixels per unit"
        inputMode="decimal"
        readOnly={readOnly}
        value={typed.scale}
        onChange={(value) => setScale({ scale: value })}
      />
      <div className={styles.pair}>
        <TextField
          label="Decimal Places"
          inputMode="numeric"
          letters={4}
          readOnly={readOnly}
          value={typed.decimals}
          onChange={(value) => setScale({ decimals: value })}
        />
        <TextField
          label="Units (mm)"
          letters={6}
          readOnly={readOnly}
          value={typed.units}
          onChange={(value) => setScale({ units: value })}
        />
      </div>
    </Card>
  );
}
