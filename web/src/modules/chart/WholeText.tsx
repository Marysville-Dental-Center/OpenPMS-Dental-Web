// SPDX-License-Identifier: AGPL-3.0-or-later
// A text in a small place. It stands there whole, in as many lines as it needs, or a button opens it: what is cut off in the middle could be a
// dose or what somebody doesn't bear.
import { useSidePanel } from "../../app/panel";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import styles from "./Chart.module.css";
import { useRoom } from "./useRoom";

export function WholeText({
  text,
  about,
  title,
  button,
  isShort,
  onOpen,
}: {
  text: string;
  /** Before the text, in quiet letters. */
  about?: string;
  /** Of the panel with the text. */
  title: string;
  /** What stands there when the text has no room. */
  button: string;
  /** Two lines at most: below the drawing. */
  isShort?: boolean;
  /** Opens it where it has a place of its own, instead of in a panel. */
  onOpen?: () => void;
}) {
  const { open, close } = useSidePanel();
  const { step, box } = useRoom(1, text);
  const openAll =
    onOpen ??
    (() =>
      void open(
        <Panel title={title} onClose={close}>
          <p className={styles.text}>{text}</p>
        </Panel>,
        { name: title, keepsPage: true },
      ));
  return (
    <div ref={box} className={`${styles.whole} ${isShort ? styles.twoLines : ""}`}>
      {step === 0 ? (
        <p className={styles.text}>
          {about && <span className={styles.quiet}>{about} </span>}
          {text}
        </p>
      ) : (
        <Button kind="link" onPress={openAll}>
          {button}
        </Button>
      )}
    </div>
  );
}
