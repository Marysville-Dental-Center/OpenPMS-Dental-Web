// SPDX-License-Identifier: AGPL-3.0-or-later
// What is chosen: a document or a mount, large, with what the API says about it now.
import type { Schemas } from "../../api/types";
import { Empty } from "../../ui/States";
import { fileKindOf } from "./answers";
import { DocumentPicture, nameOfDocument } from "./DocumentPicture";
import styles from "./Item.module.css";
import { NoteAndSignature } from "./NoteAndSignature";
import { StoredPdf } from "./out/PdfPaper";
import { Query } from "./Query";
import { type Enhancing, useEnhance } from "./useEnhance";

export const NotHere = () => (
  <Empty title="This image is not in the patient's list">
    <p>It was deleted or moved meanwhile, or it lies in a mount, or it is another patient's.</p>
  </Empty>
);

/** With a `key` for each document. */
export function ChosenDocument({ patNum, docNum }: { patNum: number; docNum: number }) {
  return (
    <Query name="getDocumentView" inputs={{ Path: { DocNum: docNum } }} patNum={patNum}>
      {(view) =>
        view.Document.PatNum !== patNum || view.Document.DocNum !== docNum ? (
          <NotHere />
        ) : (
          <OneDocument view={view} patNum={patNum} />
        )
      }
    </Query>
  );
}

function OneDocument({ view, patNum }: { view: Schemas["DocumentView"]; patNum: number }) {
  const enhancing = useEnhance(view, patNum);
  return (
    <div className={styles.item}>
      <div className={styles.large}>
        <DocumentContent view={view} enhancing={enhancing} isSmall />
      </div>
      <NoteAndSignature view={view} />
    </div>
  );
}

/** The file of a document, whatever it is. */
export function DocumentContent({
  view,
  enhancing,
  isSmall = false,
}: {
  view: Schemas["DocumentView"];
  enhancing: Enhancing;
  isSmall?: boolean;
}) {
  const { Document: document } = view;
  const kind = fileKindOf(document);
  if (view.IsNoteFile)
    return (
      <Empty title="Not shown here yet">
        <p>
          This document's file is still kept in its note. Open it once in the Windows app, which makes a file of it.
        </p>
      </Empty>
    );
  if (kind === "none")
    return (
      <Empty title="File not found">
        <p>The document names no file.</p>
      </Empty>
    );
  if (kind === "picture")
    return <DocumentPicture key={document.DocNum} view={view} enhancing={enhancing} isSmall={isSmall} />;
  if (kind === "pdf")
    return (
      <div className={styles.pdf} key={`${document.DocNum} ${document.FileName}`}>
        <StoredPdf docNum={document.DocNum ?? 0} title={nameOfDocument(view)} />
      </div>
    );
  return (
    <Empty title="Not shown here yet">
      <p>
        {[document.FileName, view.FileSize !== undefined && sizeWords(view.FileSize)].filter(Boolean).join(", ")}. Use
        the Windows app to open {kind === "video" ? "a video" : "this kind of file"}, or download it.
      </p>
    </Empty>
  );
}

export const sizeWords = (bytes: number) =>
  bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
