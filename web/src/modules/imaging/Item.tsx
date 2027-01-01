// SPDX-License-Identifier: AGPL-3.0-or-later
// What is chosen: a document or a mount, large, with what the API says about it now.
import type { Schemas } from "../../api/types";
import { Button } from "../../ui/Button";
import { Empty } from "../../ui/States";
import { fileKindOf } from "./answers";
import { DocumentPicture, nameOfDocument, type PictureProps } from "./DocumentPicture";
import styles from "./Item.module.css";
import { NoteAndSignature } from "./NoteAndSignature";
import { NoteFile } from "./NoteFile";
import { StoredPdf } from "./out/PdfPaper";
import { Query } from "./Query";
import { useEnhance } from "./useEnhance";
import { Video } from "./Video";

export const NotHere = () => (
  <Empty title="This image is not in the patient's list">
    <p>It was deleted or moved meanwhile, or it lies in a mount, or it is another patient's.</p>
  </Empty>
);

/** `hasPdfWindow`: a PDF doesn't show here (ControlImageDisplay.cs, ShowLoadedDocument). */
type Acts = Pick<PictureProps, "entries" | "onOpen"> & { hasPdfWindow: boolean };

/** With a `key` for each document. */
export function ChosenDocument({ patNum, docNum, ...acts }: { patNum: number; docNum: number } & Acts) {
  return (
    <Query name="getDocumentView" inputs={{ Path: { DocNum: docNum } }} patNum={patNum}>
      {(view) =>
        view.Document.PatNum !== patNum || view.Document.DocNum !== docNum ? (
          <NotHere />
        ) : (
          <OneDocument view={view} patNum={patNum} {...acts} />
        )
      }
    </Query>
  );
}

function OneDocument({
  view,
  patNum,
  hasPdfWindow,
  ...acts
}: { view: Schemas["DocumentView"]; patNum: number } & Acts) {
  const enhancing = useEnhance(view, patNum);
  return (
    <div className={styles.item}>
      <div className={styles.large}>
        {hasPdfWindow && fileKindOf(view.Document) === "pdf" ? (
          <Empty title={nameOfDocument(view)}>
            <p>PDFs open in a window of their own. The practice has set that in its preferences.</p>
            <Button icon="open" onPress={() => acts.onOpen?.()}>
              Open
            </Button>
          </Empty>
        ) : (
          <DocumentContent view={view} enhancing={enhancing} {...acts} isSmall />
        )}
      </div>
      <NoteAndSignature view={view} patNum={patNum} />
    </div>
  );
}

/** The file of a document, whatever it is. */
export function DocumentContent(props: PictureProps) {
  const { view } = props;
  const { Document: document } = view;
  const kind = fileKindOf(document);
  if (view.IsNoteFile) return <NoteFile key={document.DocNum} view={view} />;
  if (kind === "none")
    return (
      <Empty title="File not found">
        <p>The document names no file.</p>
      </Empty>
    );
  if (kind === "picture") return <DocumentPicture key={document.DocNum} {...props} />;
  if (kind === "pdf")
    return (
      <div className={styles.pdf} key={`${document.DocNum} ${document.FileName}`}>
        <StoredPdf docNum={document.DocNum ?? 0} title={nameOfDocument(view)} />
      </div>
    );
  if (kind === "video") return <Video key={`${document.DocNum} ${document.FileName}`} view={view} />;
  return (
    <Empty title="Not shown here yet">
      <p>
        {[document.FileName, view.FileSize !== undefined && sizeWords(view.FileSize)].filter(Boolean).join(", ")}. To
        open this kind of file, download it, or use the Windows app.
      </p>
    </Empty>
  );
}

export const sizeWords = (bytes: number) =>
  bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
