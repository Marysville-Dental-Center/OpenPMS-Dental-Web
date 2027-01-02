// SPDX-License-Identifier: AGPL-3.0-or-later
// For single images: which teeth the next one shows. After the tooth picker of the Windows app's FrmCaptureSession.

import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import { ToothPicker } from "../ToothPicker";
import styles from "./Taking.module.css";
import type { Teeth } from "./useTeeth";

export function TeethBefore({
  teeth,
  numbering,
  inWords,
}: {
  teeth: Teeth;
  numbering: Numbering;
  /** "Teeth 14, 15", as the practice counts them. */
  inWords: (stored: string) => string;
}) {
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
      {teeth.trouble && (
        <Bar kind="danger">
          <strong>
            {teeth.kept
              ? `The next image still gets the teeth from before. ${inWords(teeth.kept)}.`
              : "The next image gets no teeth."}
          </strong>{" "}
          {`What was chosen wasn't taken over. ${teeth.trouble}`}{" "}
          <Button kind="link" onPress={teeth.again}>
            Try again
          </Button>
        </Bar>
      )}
    </section>
  );
}
