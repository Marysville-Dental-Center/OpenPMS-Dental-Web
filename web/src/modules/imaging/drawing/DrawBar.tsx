// SPDX-License-Identifier: AGPL-3.0-or-later
// The buttons of Draw, in the order of the Windows app, and the fields of the scale (FrmImageScale).
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { ColorField } from "../../../ui/ColorField";
import { fromArgb } from "../../../ui/colors";
import { TextField } from "../../../ui/Field";
import { PillBar, PillButton } from "../../../ui/image-viewer/Controls";
import type { Spacing } from "../../../ui/image-viewer/image";
import { spacingOfScale } from "../../../ui/image-viewer/measure";
import { useKeys } from "../../../ui/keys";
import { pixelsPerUnit, type Scale, type Sheet, toArgb } from "../changes/drawings";
import styles from "./DrawBar.module.css";
import { GroundField, TextForm, type TextFormProps } from "./TextForm";
import type { DrawTool } from "./useDrawing";

type Tools = readonly { tool: DrawTool; text: string }[];
const MAKING: Tools = [
  { tool: "Text", text: "Text" },
  { tool: "Pen", text: "Pen" },
  { tool: "Line", text: "Line" },
  { tool: "Polygon", text: "Polygon" },
];
const OF_LINES: Tools = [
  { tool: "EditPoints", text: "Edit Points" },
  { tool: "Measure", text: "Measure" },
  { tool: "SetScale", text: "Set Scale" },
];
const CHANGING: Tools = [
  { tool: "Eraser", text: "Eraser" },
  { tool: "ChangeColor", text: "Change Color" },
];

interface ScaleFormProps {
  /** As it is stored with the image or the mount. */
  text: string;
  /** What counts as long as there is none. */
  usual: Spacing | null;
  /** How long the line is on which somebody has clicked. */
  pixels: number | null;
  onSave: (scale: Scale) => Promise<void>;
}

export function DrawBar({
  tool,
  choices,
  blocked,
  words,
  colors: { color, ground },
  onColors,
  removing,
  writing,
  more,
  onPan,
  filter,
  scale,
  text,
  onClose,
  esc,
}: {
  tool: DrawTool | null;
  choices: Record<DrawTool, () => void>;
  blocked: Blocked;
  words: string;
  colors: Pick<Sheet, "color" | "ground">;
  onColors: (change: Partial<Pick<Sheet, "color" | "ground">>) => void;
  /** Removing points without the key Shift, for a finger. */
  removing: { isOn: boolean; onChange: (isOn: boolean) => void } | undefined;
  /** Writes the length that was clicked on. */
  writing: { onWrite: () => void; isReady: boolean } | undefined;
  more: ReactNode;
  onPan: () => void;
  /** Hides what people drew, or shows it again. */
  filter: { isHiding: boolean; onChange: (isHiding: boolean) => void };
  scale: ScaleFormProps | undefined;
  text: TextFormProps | undefined;
  onClose: () => void;
  esc: { does: string; run: () => void };
}) {
  // Here and not where the tools are: what came last on the screen is asked first, and the page has an Esc of its own.
  useKeys([{ keys: "Esc", ...esc }]);
  const part = useRef<HTMLDivElement>(null);
  // The button that opened it is gone.
  useEffect(() => part.current?.querySelector("button")?.focus(), []);
  const why = blockedText(blocked);
  // As in the Windows app they come with the line. Who may not draw measures all the same.
  const hasLineTools = why !== undefined || tool === "Line" || OF_LINES.some((one) => one.tool === tool);
  const hasGround = tool === "Text" || tool === "ChangeColor";
  const buttons = (tools: Tools) =>
    tools.map(({ tool: one, text: words }) => (
      <PillButton key={one} pressed={tool === one} why={one === "Measure" ? undefined : why} onPress={choices[one]}>
        {words}
      </PillButton>
    ));
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset has a look of its own in every browser
    <div role="group" aria-label="Draw" className={styles.part} ref={part}>
      {/* While a text is written its fields stand in place of the tools, so that the picture stays as large as it can. */}
      {!text && (
        <PillBar>
          <PillButton pressed={tool === null} onPress={onPan}>
            Pan
          </PillButton>
          <hr />
          {buttons(MAKING)}
          {hasLineTools && <hr />}
          {hasLineTools && buttons(OF_LINES)}
          <hr />
          {buttons(CHANGING)}
          <PillButton
            name="Filter: hide what people drew"
            pressed={filter.isHiding}
            onPress={() => filter.onChange(!filter.isHiding)}
          >
            Filter
          </PillButton>
          {removing && (
            <>
              <hr />
              <PillButton
                name="Remove points"
                pressed={removing.isOn}
                onPress={() => removing.onChange(!removing.isOn)}
              >
                Remove
              </PillButton>
            </>
          )}
          {writing && (
            <>
              <hr />
              {/* Always there, so that the picture doesn't move when a line is clicked on. */}
              <PillButton
                name="Write it here"
                why={why ?? (writing.isReady ? undefined : "Click on a line first.")}
                onPress={writing.onWrite}
              >
                Write
              </PillButton>
            </>
          )}
          {more && <hr />}
          {more}
          <hr />
          <PillButton name="Close Draw" onPress={onClose}>
            Close
          </PillButton>
        </PillBar>
      )}
      <div className={scale || text ? styles.form : styles.below}>
        {text ? (
          <TextForm key={text.edit.of?.ImageDrawNum ?? "new"} {...text} />
        ) : scale ? (
          <ScaleForm key={scale.text} blocked={blocked} {...scale} />
        ) : (
          <>
            <ColorField
              label="Color"
              labelHidden={!hasGround}
              value={fromArgb(color) ?? "#000000"}
              onChange={(next) => onColors({ color: toArgb(next) })}
              readOnly={why !== undefined}
            />
            {hasGround && (
              <GroundField
                color={color}
                ground={ground}
                onChange={(next) => onColors({ ground: next })}
                readOnly={why !== undefined}
              />
            )}
          </>
        )}
        <p role="status">{words}</p>
      </div>
    </div>
  );
}

const numberOf = (text: string) => (text.trim() === "" ? Number.NaN : Number(text.trim()));

function ScaleForm({ text, usual, pixels, onSave, blocked }: ScaleFormProps & { blocked: Blocked }) {
  const now = spacingOfScale(text) ?? usual;
  const [known, setKnown] = useState("");
  const [unit, setUnit] = useState(now ? now.unit : "mm");
  const [each, setEach] = useState(now ? String(Number((1 / now.x).toPrecision(7))) : "");
  const [decimals, setDecimals] = useState(String(now?.decimals ?? 1));
  const [faults, setFaults] = useState<{ known?: string; unit?: string; each?: string; decimals?: string }>({});

  const calculate = () => {
    const made = pixelsPerUnit(
      [
        { x: 0, y: 0 },
        { x: pixels ?? 0, y: 0 },
      ],
      numberOf(known),
    );
    if (typeof made !== "number") return setFaults({ known: made.why });
    setFaults({});
    setEach(String(made));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const scale = { pixels: numberOf(each), decimals: numberOf(decimals), unit: unit.trim() };
    const wrong = {
      ...(!(scale.pixels >= 0.000001 && scale.pixels <= 1_000_000) && { each: "A number from 0.000001 to 1000000." }),
      ...(!(Number.isInteger(scale.decimals) && scale.decimals >= 0 && scale.decimals <= 20) && {
        decimals: "A whole number from 0 to 20.",
      }),
      ...(/\s/.test(scale.unit) && { unit: "One word, such as mm." }),
    };
    setFaults(wrong);
    if (Object.keys(wrong).length === 0) void onSave(scale);
  };
  return (
    <form aria-label="Image Scale" onSubmit={submit} noValidate>
      <TextField
        label="Known length"
        value={known}
        onChange={setKnown}
        letters={8}
        maxLength={12}
        inputMode="decimal"
        fault={faults.known}
      />
      <Button onPress={calculate}>Calculate</Button>
      <TextField label="Unit" value={unit} onChange={setUnit} letters={6} maxLength={20} fault={faults.unit} />
      <TextField
        label={`Pixels per ${unit.trim() || "unit"}`}
        value={each}
        onChange={setEach}
        letters={10}
        maxLength={16}
        inputMode="decimal"
        fault={faults.each}
      />
      <TextField
        label="Decimal places"
        value={decimals}
        onChange={setDecimals}
        letters={4}
        maxLength={2}
        inputMode="numeric"
        fault={faults.decimals}
      />
      <Button {...blocked} type="submit" kind="primary">
        Save scale
      </Button>
    </form>
  );
}
