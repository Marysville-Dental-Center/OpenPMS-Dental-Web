// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside an image: flipped or not, turned by how much, and how much of it shows (docs/pages/viewer.md). After the Windows app
// (FrmDocumentSize, and FrmDocumentSizeMount for an image in a slot).
import { type FormEvent, type RefObject, useState } from "react";
import type { Schemas } from "../../api/types";
import { Button, blockedText } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { CheckField, TextField } from "../../ui/Field";
import {
  degreesOf,
  type Lie,
  lieOf,
  type Made,
  removeCrop,
  resetAll,
  type Shown,
  sizeInSlot,
  sizeOf,
  zoomOf,
  zoomOfPixels,
} from "./changes/lie";
import type { Size } from "./layout";
import styles from "./SizeRotation.module.css";
import type { Enhancing } from "./useEnhance";

const DOES = "Size/Rotation";

const fieldsOf = (lie: Lie, slot: Size | null, image: Size) => ({
  isFlipped: lie.IsFlipped,
  degrees: String(lie.DegreesRotated),
  zoom: slot ? String(zoomOf(lie, slot, image)) : "",
});

export function SizeRotation({
  document,
  image,
  slot,
  enhancing: { lie: save, blocked },
  onClose,
  box,
}: {
  document: Schemas["Document"];
  /** As it was taken. */
  image: Size;
  /** Of an image in a mount. */
  slot: Size | null;
  enhancing: Pick<Enhancing, "lie" | "blocked">;
  onClose: () => void;
  box: RefObject<HTMLFormElement | null>;
}) {
  const lie = lieOf(document);
  const stored = fieldsOf(lie, slot, image);
  const [fields, setFields] = useState(stored);
  const [faults, setFaults] = useState<{ degrees?: string; zoom?: string }>({});
  // Turned by a button or by somebody else meanwhile: what counts now stands in the fields.
  const version = JSON.stringify(stored);
  const [filled, setFilled] = useState(version);
  if (filled !== version) {
    setFilled(version);
    setFields(stored);
    setFaults({});
  }
  const change = (next: Partial<typeof fields>) => {
    setFields({ ...fields, ...next });
    setFaults({});
  };

  const make = (to: (from: Lie) => Made) => void save(document.DocNum ?? 0, to, DOES, image);
  /** What is typed goes with each button, as in the Windows app. */
  const send = (shown: Shown | null) => {
    const DegreesRotated = degreesOf(fields.degrees, slot !== null);
    if (DegreesRotated === null)
      return setFaults({ degrees: slot ? "A whole number, like 90 or -5." : "A number, like 90 or -2.5." });
    const turned = { IsFlipped: fields.isFlipped, DegreesRotated };
    if (!slot) return make((from) => sizeOf(from, turned));
    if (shown) return make((from) => sizeInSlot(from, turned, shown, slot, image));
    const zoom = fields.zoom.trim() === "" ? Number.NaN : Number(fields.zoom);
    if (!(zoom >= 1)) return setFaults({ zoom: "At least 1, and typically closer to 100." });
    make((from) => sizeInSlot(from, turned, { zoom }, slot, image));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(null);
  };
  const isCropped = lie.CropW > 0;
  const isAsTaken = !isCropped && !lie.IsFlipped && lie.DegreesRotated === 0;
  const isFixed = blockedText(blocked) !== undefined;
  const blockedOr = (why: string | undefined) => (isFixed ? blocked : { why });
  return (
    <Card
      title={DOES}
      actions={
        <Button kind="subtle" icon="close" iconOnly onPress={onClose}>
          Close Size/Rotation
        </Button>
      }
    >
      <form ref={box} className={styles.parts} onSubmit={submit} noValidate>
        <dl className={styles.sizes}>
          <dt>Image</dt>
          <dd>{`${image.width} × ${image.height}`}</dd>
          {slot && (
            <>
              <dt>Slot</dt>
              <dd>{`${slot.width} × ${slot.height}`}</dd>
              <dt>Zoom to the original</dt>
              <dd>{`${zoomOfPixels(lie, slot, image)}%`}</dd>
            </>
          )}
          {!slot && isCropped && (
            <>
              <dt>Cropped to</dt>
              <dd>{`${lie.CropW} × ${lie.CropH}`}</dd>
            </>
          )}
        </dl>
        <CheckField
          label="Flipped left to right"
          checked={fields.isFlipped}
          onChange={(isFlipped) => change({ isFlipped })}
          readOnly={isFixed}
        />
        <div className={styles.numbers}>
          <TextField
            label="Degrees rotated"
            value={fields.degrees}
            onChange={(degrees) => change({ degrees })}
            letters={8}
            maxLength={10}
            inputMode="text"
            readOnly={isFixed}
            fault={faults.degrees}
          />
          {slot && (
            <TextField
              label="Zoom, 100 is Fit"
              value={fields.zoom}
              onChange={(zoom) => change({ zoom })}
              letters={8}
              maxLength={8}
              inputMode="decimal"
              readOnly={isFixed}
              fault={faults.zoom}
            />
          )}
        </div>
        <p className={styles.quiet}>Upside down is flipped and rotated by 180.</p>
        <div className={styles.row}>
          <Button {...blocked} type="submit">
            Save
          </Button>
          {slot ? (
            <>
              <Button {...blocked} onPress={() => send("Fit")}>
                Fit
              </Button>
              <Button {...blocked} onPress={() => send("100%")}>
                100% Pix
              </Button>
              <Button {...blocked} onPress={() => send("Fill")}>
                Expand Fill
              </Button>
            </>
          ) : (
            <>
              <Button {...blockedOr(isCropped ? undefined : "It has no crop.")} onPress={() => make(removeCrop)}>
                Remove crop
              </Button>
              <Button
                {...blockedOr(isAsTaken ? "It has no crop, flip or rotation." : undefined)}
                onPress={() => make(resetAll)}
              >
                Reset all
              </Button>
            </>
          )}
        </div>
      </form>
    </Card>
  );
}
