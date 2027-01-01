// SPDX-License-Identifier: AGPL-3.0-or-later
// In which lists of the program a message shows (Show Email In of the Windows app). It is never away for good: the patient's communication
// shows every one, and from there it is shown elsewhere again.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { readAgain } from "../../../app/data";
import { screensNow, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import styles from "./email.module.css";
import { hiddenAfter, hiddenIn, type Place, places } from "./places";
import { wordsOf } from "./words";

export function ShowIn({
  message,
  etag,
  onSaved,
  onClose,
}: {
  message: Schemas["EmailMessage"];
  etag: string | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [hidden, setHidden] = useState<readonly Place[]>(() => hiddenIn(message));
  const [wrong, setWrong] = useState<string | null>(null);
  const { save, isSaving } = useSave("updateEmailMessage");
  const memory = useQueryClient();
  const keep = async () => {
    const before = hiddenIn(message);
    if (before.length === hidden.length && before.every((one) => hidden.includes(one))) return onClose();
    setWrong(null);
    const screens = screensNow(memory, ["getEmailMessage"]);
    const saved = await save(
      { Path: { EmailMessageNum: message.EmailMessageNum ?? 0 }, Body: { HideIn: hiddenAfter(message, hidden) } },
      { etag, screens },
    );
    if (!saved.ok) {
      // Somebody else may have changed it: the next Save is about the message as it is now.
      for (const { name, inputs } of screens) readAgain(memory, [name, inputs]);
      return setWrong(`Not saved. ${wordsOf(saved.error)}`);
    }
    onSaved();
  };
  return (
    <Dialog
      title="Show e-mail in"
      onClose={() => !isSaving && onClose()}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} onPress={() => void keep()}>
            Save
          </Button>
          <Button why={isSaving ? "It is being saved." : undefined} onPress={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <div className={styles.part}>
        {wrong && <Bar kind="danger">{wrong}</Bar>}
        {places.map(({ place, text }) => (
          <CheckField
            key={place}
            label={text}
            checked={!hidden.includes(place)}
            readOnly={isSaving}
            onChange={(isShown) => setHidden(isShown ? hidden.filter((one) => one !== place) : [...hidden, place])}
          />
        ))}
        <p className={styles.quiet}>The patient's Communication shows it in any case.</p>
      </div>
    </Dialog>
  );
}
