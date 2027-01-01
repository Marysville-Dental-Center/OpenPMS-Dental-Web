// SPDX-License-Identifier: AGPL-3.0-or-later
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { Icon } from "../../ui/Icon";
import styles from "./NoteAndSignature.module.css";
import { useLoaded } from "./useLoaded";

/** Below a document, as in the Windows app, when it has one of the two. */
export function NoteAndSignature({ view }: { view: Schemas["DocumentView"] }) {
  const { Note = "", Signature = "", DocNum = 0 } = view.Document;
  if (!Note && !Signature) return null;
  return (
    <section className={styles.both} aria-label="Note and signature">
      {/* A field, as the keyboard can reach a long note in it, and as its text can be copied */}
      {Note && <textarea readOnly aria-label="Note" className={styles.note} value={Note} rows={3} />}
      {Signature && <Signed docNum={DocNum} version={view.ETag} />}
    </section>
  );
}

/** Never from memory: a note that has changed since makes the signature invalid. */
function Signed({ docNum, version }: { docNum: number; version: string }) {
  const answer = useLoaded(
    (signal) => ask("getDocumentSignature", { Path: { DocNum: docNum } }, { signal, background: true }),
    version,
  );
  return (
    <p role="status" className={styles.signed}>
      {wordsOf(answer)}
    </p>
  );
}

function wordsOf(answer: ReturnType<typeof useLoaded<{ data: Schemas["DocumentSignatureState"] }>>) {
  if (answer.is === "waiting") return "Checking the signature";
  if (answer.is === "failed") return "Signed. Whether the signature is valid can't be checked right now.";
  const { IsSigned, Valid } = answer.value.data;
  if (!IsSigned) return "Not signed";
  if (Valid === null) return "Signed with a signature pad. Only the Windows app can check this signature.";
  return Valid ? (
    <>
      <Icon name="done" /> Signed
    </>
  ) : (
    <>
      <Icon name="warning" /> Document or note has changed since it was signed
    </>
  );
}
