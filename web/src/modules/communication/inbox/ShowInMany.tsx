// SPDX-License-Identifier: AGPL-3.0-or-later
// In which lists of the program the marked messages show.
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import styles from "../email/email.module.css";
import { type Place, places } from "../email/places";
import type { Row } from "./question";
import { shownCount } from "./several";

const messages = (count: number) => (count === 1 ? "e-mail" : `${count} e-mails`);

export function ShowInMany({
  rows,
  onDone,
  onClose,
}: {
  rows: readonly Row[];
  /** What was ticked (true) or unticked. What isn't in it stays with each message as it is. */
  onDone: (changed: ReadonlyMap<Place, boolean>) => void;
  onClose: () => void;
}) {
  const [changed, setChanged] = useState<ReadonlyMap<Place, boolean>>(new Map());
  return (
    <Dialog
      title={`Show ${messages(rows.length)} in`}
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            why={changed.size === 0 ? "Nothing is changed." : undefined}
            onPress={() => onDone(changed)}
          >
            Save
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <div className={styles.part}>
        {places.map(({ place, text }) => {
          const count = shownCount(rows, place);
          const own = changed.get(place);
          const isHalf = own === undefined && count > 0 && count < rows.length;
          return (
            <span
              key={place}
              ref={(element) => {
                const box = element?.querySelector("input");
                if (box) box.indeterminate = isHalf;
              }}
            >
              <CheckField
                label={isHalf ? `${text} (${count} of ${rows.length})` : text}
                checked={own ?? count === rows.length}
                onChange={(isShown) => setChanged(new Map(changed).set(place, isShown))}
              />
            </span>
          );
        })}
        <p className={styles.quiet}>The patient's Communication shows them in any case.</p>
      </div>
    </Dialog>
  );
}
