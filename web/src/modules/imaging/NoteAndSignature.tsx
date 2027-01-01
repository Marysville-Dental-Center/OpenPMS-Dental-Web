// SPDX-License-Identifier: AGPL-3.0-or-later
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { Icon } from "../../ui/Icon";
import styles from "./NoteAndSignature.module.css";
import { openSignature, type Signature } from "./signature";
import { type Loaded, useLoaded } from "./useLoaded";

/** Below a document, as in the Windows app, when it has one of the two. */
export function NoteAndSignature({ view }: { view: Schemas["DocumentView"] }) {
  const { Note = "", Signature = "", DocNum = 0 } = view.Document;
  if (!Note && !Signature) return null;
  return (
    <section className={styles.both} aria-label="Note and signature">
      {/* A field, as the keyboard can reach a long note in it, and as its text can be copied */}
      {Note && <textarea readOnly aria-label="Note" className={styles.note} value={Note} rows={2} />}
      {Signature && <Signed docNum={DocNum} signature={Signature} version={view.ETag} />}
    </section>
  );
}

/** Never from memory: a note that has changed since makes the signature invalid. */
function Signed({ docNum, signature, version }: { docNum: number; signature: string; version: string }) {
  const answer = useLoaded(async (signal) => {
    const { data } = await ask("getDocumentSignature", { Path: { DocNum: docNum } }, { signal, background: true });
    return { ...data, drawn: data.Valid ? await openSignature(signature, data) : null };
  }, version);
  const drawn = answer.is === "here" ? answer.value.drawn : null;
  return (
    <div className={styles.signed}>
      {drawn && <Drawn signature={drawn} />}
      <p role="status">{wordsOf(answer)}</p>
    </div>
  );
}

function Drawn({ signature }: { signature: Signature }) {
  if (signature.is === "typed") return <p className={`${styles.box} ${styles.typed}`}>{signature.text}</p>;
  const { strokes, width, height } = signature;
  return (
    <svg className={styles.box} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Signature">
      {strokes.map((points, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they never change
        <polyline key={at} points={points.join(" ")} />
      ))}
    </svg>
  );
}

function wordsOf(answer: Loaded<Schemas["DocumentSignatureState"]>) {
  if (answer.is === "waiting") return "Checking the signature";
  if (answer.is === "failed") return "Signed. Whether the signature is valid can't be checked right now.";
  const { IsSigned, Valid } = answer.value;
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
