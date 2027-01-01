// SPDX-License-Identifier: AGPL-3.0-or-later
// A value as it stands on the page: how much it matters, the practice's color as a dot, and what its text leads to.
import { Fragment } from "react";
import { Link } from "../../app/Link";
import { useTell } from "../../app/notice";
import { Button } from "../../ui/Button";
import styles from "./Family.module.css";
import { type Found, piecesOf } from "./links";
import type { ValueLook } from "./looks";

function Lead({ found }: { found: Found }) {
  const tell = useTell();
  if (found.kind === "web")
    return (
      <a href={found.address} target="_blank" rel="noopener noreferrer">
        {found.text}
      </a>
    );
  if (found.kind === "patient") return <Link to={`/patients/${found.number}/family`}>{found.text}</Link>;
  if (found.kind === "task") return <Link to={`/tasks/${found.number}`}>{found.text}</Link>;
  // A browser opens no folders, so the path is there to be pasted.
  const copy = () =>
    void navigator.clipboard?.writeText(found.text).then(
      () => tell({ kind: "done", text: "The path is copied." }),
      () => tell({ kind: "warning", text: "The path couldn't be copied. Mark it and press Ctrl+C." }),
    );
  return (
    <>
      {found.text}{" "}
      <Button kind="subtle" onPress={copy}>
        Copy path
      </Button>
    </>
  );
}

/** A text in which addresses, patients and tasks can be opened. */
export const Words = ({ children }: { children: string }) =>
  piecesOf(children).map((piece, at) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the same text has the same pieces in the same order
    <Fragment key={at}>{typeof piece === "string" ? piece : <Lead found={piece} />}</Fragment>
  ));

export function Value({ value, look = {} }: { value: string; look?: ValueLook | undefined }) {
  const classes = [styles.value, look.isBold && styles.bold, look.isAlert && styles.alert, look.isOld && styles.quiet];
  return (
    <span className={classes.filter(Boolean).join(" ")}>
      {look.color && <i className={styles.dot} style={{ backgroundColor: look.color }} />}
      <Words>{value}</Words>
    </span>
  );
}
