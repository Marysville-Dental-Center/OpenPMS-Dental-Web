// SPDX-License-Identifier: AGPL-3.0-or-later
// The note of an image, and its signature (docs/pages/image-info.md). After FrmDocSign.xaml.cs: the signature is for the file and the note as they
// are, so one that is there goes as soon as the note changes, and one signs again.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { NoteField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { SignatureBox, type Stroke, signatureOf } from "../../ui/SignatureBox";
import { Failed, Loading } from "../../ui/States";
import { whenWords } from "./changes/info";
import { toSign } from "./changes/rights";
import { listOf, viewOf } from "./changes/shown";
import { Signed } from "./Signed";

const title = "Note and Signature";
/** As many letters a note has at most. */
const LONGEST = 65_535;
const nothing: readonly Stroke[] = [];

/** `useSign(patNum)(docNum)` opens the panel. */
export function useSign(patNum: number): (docNum: number) => Promise<boolean> {
  const { open } = useSidePanel();
  return useCallback(
    (docNum) =>
      open(<SignPanel patNum={patNum} docNum={docNum} />, { name: `note and signature of document ${docNum}` }),
    [open, patNum],
  );
}

function SignPanel({ patNum, docNum }: { patNum: number; docNum: number }) {
  const { close } = useSidePanel();
  const { data, error } = useApi("getDocumentView", { Path: { DocNum: docNum } }, { shown: { PatNums: [patNum] } });
  const view = data?.data;
  const isOurs = view?.Document.PatNum === patNum;
  // Then what was read before must not stay on the screen either.
  const isRefused = error instanceof ApiError && error.status < 500;
  if (view && isOurs && !isRefused) return <OfImage view={view} patNum={patNum} />;
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title={title} onClose={close}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request}>
          <p>{trouble.text}</p>
        </Failed>
      ) : view ? (
        <Failed title="This isn't this patient's">
          <p>It was moved to another patient meanwhile.</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

const withPlainLines = (text: string) => text.replace(/\r\n?/g, "\n");

function OfImage({ view, patNum }: { view: Schemas["DocumentView"]; patNum: number }) {
  const { DocNum = 0, Note = "", Signature = "", Description, DateCreated } = view.Document;
  const { close } = useSidePanel();
  const { missing } = useRights();
  const tell = useTell();
  const memory = useQueryClient();
  const { save, isSaving } = useSave("signDocument");
  const [draft, setDraft] = useState<string | null>(null);
  const [strokes, setStrokes] = useState(nothing);
  const [isCleared, setCleared] = useState(false);
  /** The version that was seen when somebody began. What a colleague changes after that nobody has signed here. */
  const [began, setBegan] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const stored = withPlainLines(Note);
  const note = draft ?? stored;
  const isChanged = note !== stored;
  const isDrawn = strokes.length > 0;
  /** The one that is there stays. */
  const isKept = Boolean(Signature) && !isCleared && !isChanged && !isDrawn;
  const isUnsaved = isChanged || isDrawn || (isCleared && Boolean(Signature));
  useUnsaved(isUnsaved);

  const why = blockedText(toSign(missing, view.Document));
  const fault = note.length > LONGEST ? `The note is too long: at most ${LONGEST} letters.` : undefined;
  const isOld = error instanceof ApiError && error.status === 412;
  const trouble = error ? troubleOf(error) : null;
  const begin = () => setBegan((before) => before ?? view.ETag);

  const onSave = async (): Promise<boolean> => {
    if (fault) return false;
    if (!isUnsaved) return true;
    setError(null);
    const own = viewOf({ patNum, docNum: DocNum });
    const Body: Schemas["DocumentSignature"] = {
      ...(isChanged && { Note: note.replace(/\n/g, "\r\n") }),
      ...(isDrawn ? signatureOf(strokes) : Signature && { Clear: true }),
    };
    const saved = await save({ Path: { DocNum }, Body }, { etag: began ?? view.ETag, screens: [own, listOf(patNum)] });
    if (!saved.ok) {
      setError(saved.error);
      if (saved.error instanceof ApiError && saved.error.status === 412) {
        // What was typed stays. A signature was for what stood here before.
        setBegan(null);
        setStrokes(nothing);
        setCleared(false);
      }
      void memory.invalidateQueries({ queryKey: [own.name, own.inputs], exact: true });
      return false;
    }
    setDraft(null);
    setStrokes(nothing);
    setCleared(false);
    setBegan(null);
    tell({ kind: "done", text: isDrawn ? "Signed" : "Saved" });
    return true;
  };

  return (
    <Panel
      title={title}
      about={[whenWords(DateCreated), Description].filter(Boolean).join(": ")}
      message={
        (why || trouble) && (
          <>
            {why && <Bar kind="info">{why}</Bar>}
            {trouble && (
              <Bar kind="danger">
                <strong>{trouble.title}.</strong>{" "}
                {isOld
                  ? "The note that you typed is still here. Look at what is stored now, then sign and save again."
                  : trouble.text}
              </Bar>
            )}
          </>
        )
      }
      {...(!why && { onSave })}
      isSaving={isSaving}
      isUnsaved={isUnsaved}
      onClose={close}
    >
      <NoteField
        label="Note"
        value={note}
        rows={6}
        fault={fault}
        hint={isOld && isChanged ? `Changed by someone else. Stored now: ${stored || "nothing"}` : undefined}
        readOnly={why !== undefined}
        onChange={(text) => {
          begin();
          setDraft(text);
        }}
      />
      <Section
        title="Signature"
        actions={
          isKept &&
          !why && (
            <Button
              onPress={() => {
                begin();
                setCleared(true);
              }}
            >
              Clear
            </Button>
          )
        }
      >
        {isKept ? (
          <Signed docNum={DocNum} signature={Signature} version={view.ETag} />
        ) : (
          <SignatureBox
            label="Sign here"
            strokes={strokes}
            about={Signature ? "The signature goes when you save, unless you sign again" : undefined}
            why={why}
            onChange={(next) => {
              begin();
              setStrokes(next);
            }}
          />
        )}
        <p>A signature is for the image and the note as they are. When one of them changes, it is no longer valid.</p>
      </Section>
    </Panel>
  );
}
