// SPDX-License-Identifier: AGPL-3.0-or-later
// For single images: which teeth the next one shows. After the tooth picker of the Windows app's FrmCaptureSession.
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import { ToothPicker } from "../ToothPicker";
import styles from "./Taking.module.css";
import type { Teeth } from "./useTeeth";

export function TeethBefore({ teeth, numbering }: { teeth: Teeth; numbering: Numbering }) {
  return (
    <section className={styles.teeth} aria-labelledby="teeth-before">
      <h2 id="teeth-before">Teeth of the next image</h2>
      <ToothPicker
        value={teeth.chosen.value}
        onChange={teeth.choose}
        numbering={numbering}
        readOnly={teeth.isOff}
        why="Only between two images: wait until the sensor is ready again."
      />
    </section>
  );
}
