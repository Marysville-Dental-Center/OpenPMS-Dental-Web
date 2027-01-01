// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside an image: its presets, brightness, contrast and filters (docs/pages/viewer.md). After the Windows app (ControlImageEnhance.cs).
import { type FormEvent, type MouseEvent, type RefObject, useId, useState } from "react";
import type { Schemas } from "../../api/types";
import { useRights } from "../../app/rights";
import { Button, blockedText } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { CheckField, TextField } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Menu, MenuButton, type MenuEntries } from "../../ui/Menu";
import {
  asTaken,
  brightnessWords,
  type Filters,
  gammaWords,
  isDicom,
  isOwn,
  type Preset,
  presetOfLook,
  SLIDERS,
  SMOOTH,
  withFilters,
  withPreset,
} from "./changes/look";
import { imagesInSlots } from "./changes/mounts";
import { deleteQuestion, usePresets, whyNoName } from "./changes/usePresets";
import styles from "./Enhance.module.css";
import { Slider } from "./Slider";
import type { Enhancing } from "./useEnhance";

const numberOf = (preset: Preset | undefined) => preset?.ImageAdjustPresetNum ?? 0;

export function Enhance({
  view,
  mount,
  enhancing,
  box,
}: {
  view: Schemas["DocumentView"];
  /** The one that the image lies in, once it is read. */
  mount: Schemas["MountView"] | undefined;
  enhancing: Enhancing;
  /** For the key that goes to the controls. */
  box: RefObject<HTMLDivElement | null>;
}) {
  const { look, choose, levels, chooseLevels, blocked } = enhancing;
  const { FileName: fileName } = view.Document;
  const why = blockedText(blocked);
  const whyId = useId();
  const isFixed = why !== undefined;
  const { Gamma, Sharpen, Smooth, IsAutoContrast, IsInverted } = look.filters;
  const filter = (next: Partial<Filters>, isSettled = true) => void choose(withFilters(look, next), isSettled);
  const fixed = { isFixed, describedBy: isFixed ? whyId : undefined };
  return (
    <Card title="Enhance" actions={<span className={styles.quiet}>This image</span>}>
      <div ref={box} className={styles.parts}>
        {why && (
          <p id={whyId} className={styles.why}>
            <Icon name="lock" />
            {why}
          </p>
        )}
        <Presets fileName={fileName} enhancing={enhancing} />
        <div className={styles.sliders}>
          <Slider
            name="Brightness"
            {...SLIDERS.brightness}
            {...fixed}
            value={levels.brightness}
            text={brightnessWords(levels.brightness)}
            onValue={(brightness, isSettled) => chooseLevels({ brightness }, isSettled)}
          />
          <Slider
            name="Contrast"
            {...SLIDERS.contrast}
            {...fixed}
            value={levels.contrast}
            text={String(levels.contrast)}
            onValue={(contrast, isSettled) => chooseLevels({ contrast }, isSettled)}
          />
          <Slider
            name="Gamma"
            {...SLIDERS.gamma}
            {...fixed}
            value={Gamma}
            text={gammaWords(Gamma)}
            onValue={(next, isSettled) => filter({ Gamma: next }, isSettled)}
          />
          <Slider
            name="Sharpen"
            {...SLIDERS.sharpen}
            {...fixed}
            value={Sharpen}
            text={String(Sharpen)}
            onValue={(next, isSettled) => filter({ Sharpen: next }, isSettled)}
          />
          <Slider
            name="Smooth"
            low={0}
            high={SMOOTH.length - 1}
            step={1}
            {...fixed}
            value={SMOOTH.indexOf(Smooth)}
            text={Smooth}
            onValue={(next, isSettled) => filter({ Smooth: SMOOTH[next] ?? "Off" }, isSettled)}
          />
        </div>
        <div className={styles.ticks}>
          <CheckField
            label="Auto contrast"
            checked={IsAutoContrast}
            readOnly={isFixed}
            onChange={(next) => filter({ IsAutoContrast: next })}
          />
          <CheckField
            label="Invert"
            checked={IsInverted}
            readOnly={isFixed}
            onChange={(next) => filter({ IsInverted: next })}
          />
        </div>
        <div className={styles.row}>
          <Button {...blocked} onPress={() => void choose(asTaken(look, fileName))}>
            Reset
          </Button>
          {view.Place && <AllInMount mount={mount} fileName={fileName} enhancing={enhancing} />}
        </div>
        <p className={styles.quiet}>
          {isDicom(fileName) ? (
            <>
              Saved by itself when a slider is let go. <b>Original</b>, or the key O, shows it without filters. Presets
              and Reset leave the brightness and contrast of this kind of X-ray.
            </>
          ) : (
            <>
              Saved by itself when a slider is let go. The image as it was taken is kept: <b>Original</b>, or press O.
            </>
          )}
        </p>
      </div>
    </Card>
  );
}

function AllInMount({
  mount,
  fileName,
  enhancing: { look, lookOfAll, blocked },
}: {
  mount: Schemas["MountView"] | undefined;
  fileName: string | undefined;
  enhancing: Enhancing;
}) {
  const ask = useAsk();
  const all = async () => {
    if (!mount) return;
    const count = imagesInSlots(mount).length;
    const question = {
      title: `Give all ${count} images of this mount these settings?`,
      text: "It can't be taken back in one step, as each of them may look another way now.",
      yes: "Change all",
      isCareful: true,
    };
    if (await ask(question)) await lookOfAll(look, fileName, mount);
  };
  return (
    <Button
      {...(blockedText(blocked) ? blocked : { why: mount ? undefined : "The mount isn't read yet." })}
      onPress={() => void all()}
    >
      All in mount…
    </Button>
  );
}

// ---- Presets ---------------------------------------------------------------------------------------------------------------------------

/** Each as a button, and the one whose look the image has is pressed. What can be done with an own one: right click, or "…". */
function Presets({
  fileName,
  enhancing: { look, choose, blocked },
}: {
  fileName: string | undefined;
  enhancing: Enhancing;
}) {
  const { presets, add, rename, update, remove } = usePresets();
  const mayChange = useRights().missing("ImageAdjustPresets");
  const ask = useAsk();
  const chosen = presetOfLook(look, presets, fileName);
  /** The own one that was chosen last. It stays when the sliders move on from there, as "Update" is for just that. */
  const [lastOwn, setLastOwn] = useState(0);
  const [menu, setMenu] = useState<{ preset: Preset; at: { x: number; y: number } } | null>(null);
  const [naming, setNaming] = useState<{ of: Preset | null } | null>(null);

  const own = presets.find(
    (one) => isOwn(one) && numberOf(one) === (chosen && isOwn(chosen) ? numberOf(chosen) : lastOwn),
  );
  const entriesOf = (preset: Preset): MenuEntries => [
    { text: "Rename…", ...mayChange, onSelect: () => setNaming({ of: preset }) },
    {
      text: "Update to the current settings",
      ...mayChange,
      onSelect: () => void update(preset, look, fileName),
    },
    "line",
    {
      text: "Delete",
      isDanger: true,
      ...mayChange,
      onSelect: async () => {
        const question = { title: deleteQuestion(preset), text: "It is gone for everybody. No image changes." };
        if (await ask({ ...question, yes: "Delete", isDanger: true })) await remove(preset);
      },
    },
  ];
  const openMenu = (preset: Preset, event: MouseEvent<HTMLElement>) => {
    if (!isOwn(preset)) return;
    event.preventDefault();
    // The menu key has no place of its own.
    const button = event.currentTarget.getBoundingClientRect();
    const byMouse = event.clientX !== 0 || event.clientY !== 0;
    setMenu({
      preset,
      at: byMouse ? { x: event.clientX, y: event.clientY } : { x: button.left, y: button.bottom },
    });
  };

  return (
    <>
      <fieldset className={styles.presets}>
        <legend className="only-read">Presets</legend>
        {presets.map((preset) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: the button in it has the focus, and the menu key works there
          <span key={`${numberOf(preset)} ${preset.Description}`} onContextMenu={(event) => openMenu(preset, event)}>
            <Button
              {...blocked}
              pressed={preset === chosen}
              onPress={() => {
                if (isOwn(preset)) setLastOwn(numberOf(preset));
                void choose(withPreset(look, preset, fileName));
              }}
            >
              {preset.Description}
            </Button>
          </span>
        ))}
        {own && (
          <MenuButton icon="more" iconOnly kind="subtle" entries={entriesOf(own)}>
            {`Change the preset ${own.Description}`}
          </MenuButton>
        )}
      </fieldset>
      {menu && (
        <Menu
          label="Preset"
          head={menu.preset.Description}
          entries={entriesOf(menu.preset)}
          at={menu.at}
          onClose={() => setMenu(null)}
        />
      )}
      {naming ? (
        <NameOfPreset
          key={numberOf(naming.of ?? undefined)}
          of={naming.of}
          onCancel={() => setNaming(null)}
          onName={async (name) => {
            const isSaved = naming.of ? await rename(naming.of, name) : await add(name, look, fileName);
            if (isSaved) setNaming(null);
          }}
        />
      ) : (
        <div className={styles.last}>
          <Button {...mayChange} onPress={() => setNaming({ of: null })}>
            Save as preset…
          </Button>
        </div>
      )}
    </>
  );
}

/** In its place, so that the image stays in view while one thinks of a name. */
function NameOfPreset({
  of,
  onName,
  onCancel,
}: {
  of: Preset | null;
  onName: (name: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(of?.Description ?? "");
  const [fault, setFault] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const why = whyNoName(name);
    setFault(why);
    if (why || isSaving) return;
    setSaving(true);
    await onName(name);
    setSaving(false);
  };
  return (
    <form className={styles.name} onSubmit={(event) => void save(event)}>
      <TextField
        ref={focusFirst}
        label={of ? `New name of the preset ${of.Description}` : "Name of the new preset"}
        hint={of ? undefined : "Everybody can use it."}
        value={name}
        fault={fault}
        onChange={setName}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          // Only this, and not the page.
          event.preventDefault();
          onCancel();
        }}
      />
      <div className={styles.row}>
        <Button type="submit" busy={isSaving}>
          {of ? "Rename" : "Save preset"}
        </Button>
        <Button kind="subtle" onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
const focusFirst = (input: HTMLInputElement | null) => {
  input?.focus();
  // With its buttons, which may be below the edge.
  input?.form?.scrollIntoView?.({ block: "nearest" });
};
