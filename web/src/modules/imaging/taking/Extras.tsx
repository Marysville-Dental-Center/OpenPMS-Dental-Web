// SPDX-License-Identifier: AGPL-3.0-or-later
// What was taken after the last slot: it lies beside the mount, each with its number. After the Windows app's session window (CaptureSessionViewModel.cs,
// the strip under the slots).
import type { ImageLine } from "../../../api/helper";
import { onPicture } from "../../../ui/image-viewer/onPicture";
import { Picture } from "./Large";
import type { View } from "./slots";
import styles from "./Taking.module.css";
import { isPart } from "./told";

export const extrasOf = (images: readonly ImageLine[]): ImageLine[] => images.filter(({ Extra }) => Boolean(Extra));

/** Its image in the chart. */
export const extraIn = (view: View, line: ImageLine) =>
  line.State === "Filed" ? view.Documents.find(({ Document }) => Document.DocNum === line.DocNum) : undefined;

interface ExtrasProps {
  view: View;
  extras: readonly ImageLine[];
  /** The key of the one that shows large. */
  chosen: string | null;
  onPress: (image: string) => void;
  /** The number of the one that the sensor waits for. */
  next: number | null;
}

export function Extras({ view, extras, chosen, onPress, next }: ExtrasProps) {
  if (extras.length === 0 && next === null) return null;
  return (
    <ul className={`${styles.extras} ${onPicture}`} aria-label="Beside the mount">
      {extras.map((line) => {
        const name = `Extra ${line.Extra}`;
        const image = extraIn(view, line);
        const tag =
          line.State === "Waits" ? "It waits for a person" : !image ? "Filing" : isPart(line) ? "Incomplete" : "";
        return (
          <li key={line.Image}>
            <button
              type="button"
              className={styles.extra}
              aria-pressed={line.Image === chosen}
              aria-label={[name, tag].filter(Boolean).join(", ")}
              onClick={() => onPress(line.Image)}
            >
              {image && <Picture image={image} label={name} longest={320} />}
              <span className={styles.order}>{name}</span>
              {tag && <span className={styles.tag}>{tag}</span>}
            </button>
          </li>
        );
      })}
      {next !== null && (
        <li>
          <span className={`${styles.extra} ${styles.next}`}>
            <span className={styles.order}>{`Extra ${next}`}</span>
            <span className={styles.tag}>Next image</span>
          </span>
        </li>
      )}
    </ul>
  );
}
