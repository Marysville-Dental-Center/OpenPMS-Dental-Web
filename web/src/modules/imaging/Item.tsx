// SPDX-License-Identifier: AGPL-3.0-or-later
// What is chosen: a document or a mount, large, with what the API says about it now.
import { api } from "../../api/client";
import type { Schemas } from "../../api/types";
import { troubleOf } from "../../app/problems";
import { Empty, Failed, Loading } from "../../ui/States";
import { fileKindOf } from "./answers";
import { DocumentPicture, nameOfDocument } from "./DocumentPicture";
import styles from "./Item.module.css";
import { NoteAndSignature } from "./NoteAndSignature";
import { Query } from "./Query";
import { useAddress } from "./Still";
import { type Enhancing, useEnhance } from "./useEnhance";
import { useLoaded } from "./useLoaded";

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
  if (kind === "pdf") return <Pdf key={`${document.DocNum} ${document.FileName}`} view={view} />;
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

/** In the browser's own view. */
function Pdf({ view }: { view: Schemas["DocumentView"] }) {
  const { DocNum = 0 } = view.Document;
  const file = useLoaded(async (signal) => {
    const answer = await api("getDocumentFile", { Path: { DocNum } }, { signal });
    // Said by the page and not by the file: whatever is in it, the browser takes it for a PDF and never for a page that runs something.
    return new Blob([answer], { type: "application/pdf" });
  }, "");
  if (file.is === "waiting") return <Loading />;
  if (file.is === "failed") {
    const trouble = troubleOf(file.error);
    return (
      <Failed title="The file can't be shown" request={trouble.request} onRetry={file.again}>
        <p>{[trouble.title, trouble.text].filter(Boolean).join(" ")}</p>
      </Failed>
    );
  }
  return <PdfFrame file={file.value} title={nameOfDocument(view)} />;
}

function PdfFrame({ file, title }: { file: Blob; title: string }) {
  const address = useAddress(file);
  return address && <iframe className={styles.pdf} src={address} title={title} />;
}
