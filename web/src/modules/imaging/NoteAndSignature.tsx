// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { useRights } from "../../app/rights";
import { Button, blockedText } from "../../ui/Button";
import { toSign } from "./changes/rights";
import styles from "./NoteAndSignature.module.css";
import { useSign } from "./Sign";
import { Signed } from "./Signed";

/** Below a document, as in the Windows app, when it has one of the two. A double click opens them to be changed, as there. */
export function NoteAndSignature({ view, patNum }: { view: Schemas["DocumentView"]; patNum: number }) {
  const { Note = "", Signature = "", DocNum = 0 } = view.Document;
  const { missing } = useRights();
  const tell = useTell();
  const openSign = useSign(patNum);
  if (!Note && !Signature) return null;
  const blocked = toSign(missing, view.Document);
  const open = () => {
    const why = blockedText(blocked);
    if (why) tell({ kind: "warning", text: why });
    else void openSign(DocNum);
  };
  return (
    <section className={styles.both} aria-label="Note and signature" onDoubleClick={open}>
      {/* A field, as the keyboard can reach a long note in it, and as its text can be copied */}
      {Note && <textarea readOnly aria-label="Note" className={styles.note} value={Note} rows={2} />}
      {Signature && <Signed docNum={DocNum} signature={Signature} version={view.ETag} />}
      <Button {...blocked} onPress={open}>
        {Signature ? "Change" : "Sign"}
      </Button>
    </section>
  );
}
