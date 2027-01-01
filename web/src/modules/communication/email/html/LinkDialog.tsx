// SPDX-License-Identifier: AGPL-3.0-or-later
// A link to a page on the web (FrmExternalLink, "Insert Link to External Resource").
import { useState } from "react";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";
import { TextField } from "../../../../ui/Field";
import styles from "../email.module.css";

/** `start`: the words that were marked. */
export function LinkDialog({
  start,
  onDone,
  onClose,
}: {
  start: string;
  onDone: (address: string, words: string) => void;
  onClose: () => void;
}) {
  const [address, setAddress] = useState("");
  const [words, setWords] = useState(start);
  const insert = () => onDone(address.trim().replaceAll('"', "%22"), words);
  return (
    <Dialog
      title="Insert Link to External Resource"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={insert}>
            Insert
          </Button>
          <Button onPress={() => onDone("", "")}>Empty Link</Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <div className={styles.part}>
        <TextField label="URL" hint="Such as https://www.example.com" value={address} onChange={setAddress} />
        <TextField label="Display Text" value={words} onChange={setWords} />
      </div>
    </Dialog>
  );
}
