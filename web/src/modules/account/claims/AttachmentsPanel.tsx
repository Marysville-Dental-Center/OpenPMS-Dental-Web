// SPDX-License-Identifier: AGPL-3.0-or-later
// Claim Attachments: pictures and PDFs that go along with a claim, from the patient's images, from this computer, or pasted. A file is given to the
// practice's store as it is added; on the claim it is with Save.
import { type ClipboardEvent, useEffect, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useFile } from "../../../app/files";
import { Inside } from "../../../app/Inside";
import { useUnsaved } from "../../../app/panel";
import { isCancelled } from "../../../app/questions";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { NoteField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PdfViewer } from "../../../ui/PdfViewer";
import { Failed, Loading, Nothing } from "../../../ui/States";
import {
  type Attached,
  attachedOf,
  attachmentsBody,
  type Kind,
  kindOf,
  longestNarrative,
  nameFor,
  uploadForm,
} from "./attachments";
import styles from "./Claim.module.css";
import type { Data } from "./claim-rows";
import { wordsOf } from "./FinalizePayment";
import { OfClaim, type Opened } from "./OfClaim";
import { useClaimSaves } from "./saves";

const title = "Claim Attachments";
export const AttachmentsPanel = (given: Opened) => (
  <OfClaim title={title} {...given}>
    {({ data }) => <Form data={data} {...given} />}
  </OfClaim>
);

/** One that isn't in the store yet, or couldn't be given to it. */
interface Coming {
  key: string;
  file: File;
  ImgType: Kind;
  form: FormData;
  why: string | null;
}

function Form({ data: read, ClaimNum, onClose }: { data: Data } & Opened) {
  /** As it was when one began. Who saves over something newer is told. */
  const [data] = useState(read);
  const { Claim } = data;
  const saves = useClaimSaves({ ClaimNum, ETag: Claim.ETag });
  const { save: upload } = useSave("uploadClaimAttach");
  const [all, setAll] = useState(() => attachedOf(data));
  const [coming, setComing] = useState<readonly Coming[]>([]);
  const [narrative, setNarrative] = useState(Claim.Narrative ?? "");
  const [chosen, setChosen] = useState<string | null>(all[0]?.key ?? null);
  const [isPicking, setPicking] = useState(false);
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const body = attachmentsBody(data, all, narrative);
  const isChanged = body !== undefined || coming.length > 0;
  useUnsaved(isChanged);
  const one = all.find(({ key }) => key === chosen);

  const give = async (next: Coming) => {
    setComing((before) => [...before.filter(({ key }) => key !== next.key), { ...next, why: null }]);
    const kept = await upload({ Body: next.form });
    if (!kept.ok) {
      const why = isInDoubt(kept.error) ? "No answer came. Retry stores it only once." : wordsOf(kept.error);
      return setComing((before) => before.map((other) => (other.key === next.key ? { ...other, why } : other)));
    }
    const { ActualFileName } = kept.data;
    const { key, file, ImgType } = next;
    setComing((before) => before.filter((other) => other.key !== key));
    setAll((before) => [...before, { key, name: file.name, ActualFileName, ImageReferenceId: 0, ImgType, file }]);
    setChosen(key);
  };
  const add = async (files: readonly File[], ImgType: Kind) => {
    setMessage(null);
    for (const given of files) {
      if (given.size === 0) {
        setMessage({ text: `${given.name} isn't attached: it is empty, or can't be read.`, isDoubt: false });
        continue;
      }
      const kind = await kindOf(given);
      if (!kind) {
        setMessage({
          text: `${given.name} isn't attached: only pictures (JPEG, PNG, GIF) and PDFs can go with a claim.`,
          isDoubt: false,
        });
        continue;
      }
      const file = new File([given], nameFor(given.name, kind), { type: kind === "pdf" ? "application/pdf" : kind });
      await give({ key: crypto.randomUUID(), file, ImgType, form: await uploadForm(ClaimNum, file), why: null });
    }
  };
  const paste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files];
    // A text goes where one types.
    if (files.length === 0) return;
    event.preventDefault();
    void add(files, "Attachment");
  };
  const readClipboard = async () => {
    setMessage(null);
    try {
      const items = await navigator.clipboard.read();
      const found = items.flatMap((item) =>
        item.types.filter((type) => type.startsWith("image/")).map((type) => ({ item, type })),
      );
      if (found.length === 0)
        return setMessage({ text: "Could not find a valid image on the clipboard.", isDoubt: false });
      const files = await Promise.all(
        found.map(async ({ item, type }) => new File([await item.getType(type)], "pasted image", { type })),
      );
      await add(files, "Attachment");
    } catch {
      setMessage({
        text: "The browser doesn't let this page read the clipboard. Press Ctrl+V here instead.",
        isDoubt: false,
      });
    }
  };

  const save = async () => {
    if (isSaving) return false;
    if (coming.length > 0) {
      setMessage({ text: "Not every file is stored yet. Press Retry, or take it off.", isDoubt: false });
      return false;
    }
    if (all.some(({ name }) => name.trim() === "")) {
      setMessage({ text: "Each attachment needs a name.", isDoubt: false });
      return false;
    }
    if (!body) {
      onClose();
      return true;
    }
    setMessage(null);
    setSaving(true);
    const saved = await saves.save(body);
    setSaving(false);
    if (saved.ok) {
      onClose();
      return true;
    }
    if (saved.error instanceof ApiError && saved.error.status === 412)
      setMessage({
        text: "Someone else changed this claim meanwhile. Nothing is saved; close the panel to see the claim as it is now.",
        isDoubt: false,
      });
    else if (!isCancelled(saved.error)) setMessage({ text: wordsOf(saved.error), isDoubt: isInDoubt(saved.error) });
    return false;
  };
  const change = (key: string, name: string) =>
    setAll((before) => before.map((other) => (other.key === key ? { ...other, name } : other)));
  return (
    <Panel
      title={title}
      isWide
      onClose={onClose}
      isUnsaved={isChanged}
      isSaving={isSaving}
      onSave={save}
      message={
        message && (
          <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
            {message.text}
          </Bar>
        )
      }
    >
      <div className={styles.panel} onPaste={paste}>
        {isPicking ? (
          <Inside
            id="image-file"
            PatNum={data.PatNum}
            chosenFor={{ For: "Claim", ClaimNum }}
            onCancel={() => setPicking(false)}
            onFile={(file, { ImgType }) => {
              setPicking(false);
              void add([file], ImgType === "Radiograph" || ImgType === "Photo" ? ImgType : "Document");
            }}
          />
        ) : (
          <>
            <Section
              title={all.length === 1 ? "1 attachment" : `${all.length} attachments`}
              actions={
                <div className={styles.buttons}>
                  <Button icon="add" onPress={() => setPicking(true)}>
                    Add Image
                  </Button>
                  <Button onPress={() => void readClipboard()}>Paste Image</Button>
                  <Button onPress={() => input.current?.click()}>From this computer</Button>
                  <input
                    ref={input}
                    type="file"
                    hidden
                    multiple
                    accept="image/jpeg,image/png,image/gif,application/pdf"
                    aria-label="Files to attach"
                    onChange={(event) => {
                      const files = [...(event.target.files ?? [])];
                      event.target.value = "";
                      void add(files, "File");
                    }}
                  />
                </div>
              }
            >
              {all.length + coming.length === 0 && <Nothing>Nothing is attached.</Nothing>}
              <ul className={styles.files}>
                {all.map(({ key, name, ImgType }) => (
                  <li key={key} data-chosen={key === chosen}>
                    <Button aria={{ "aria-expanded": key === chosen }} onPress={() => setChosen(key)}>
                      {name || "Without a name"}
                    </Button>
                    <span className={styles.quiet}>{kindNames[ImgType ?? "File"]}</span>
                    <Button
                      kind="subtle"
                      onPress={() => setAll((before) => before.filter((other) => other.key !== key))}
                      aria={{ "aria-label": `Remove ${name}` }}
                    >
                      Remove
                    </Button>
                  </li>
                ))}
                {coming.map((next) => (
                  <li key={next.key}>
                    <span>{next.file.name}</span>
                    {next.why === null ? (
                      <span className={styles.quiet}>Storing it</span>
                    ) : (
                      <>
                        <span>{next.why}</span>
                        <Button onPress={() => void give(next)}>Retry</Button>
                        <Button
                          kind="subtle"
                          onPress={() => setComing((before) => before.filter(({ key }) => key !== next.key))}
                        >
                          Take it off
                        </Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
            {one && (
              <>
                <TextField
                  label="File Name"
                  value={one.name}
                  maxLength={255}
                  onChange={(name) => change(one.key, name)}
                />
                <Shown key={one.key} one={one} />
              </>
            )}
            <NoteField
              label="Narrative (optional)"
              value={narrative}
              hint={`${narrative.length}/${longestNarrative}`}
              onChange={(text) => setNarrative(text.slice(0, longestNarrative))}
            />
            <p className={styles.quiet}>
              They go along when the claim is sent. To cut a part out of the screen: Windows+Shift+S, then Paste Image.
            </p>
          </>
        )}
      </div>
    </Panel>
  );
}

const kindNames: Readonly<Record<Kind, string>> = {
  Document: "Document",
  Radiograph: "X-ray",
  Photo: "Photo",
  File: "File",
  Attachment: "Picture",
};

function Shown({ one: { ClaimAttachNum, file: own, name } }: { one: Attached }) {
  const stored = useFile(
    "getClaimAttachFile",
    own === undefined && ClaimAttachNum ? { Path: { ClaimAttachNum } } : null,
  );
  const file = own ?? stored.file;
  const [shown, setShown] = useState<{ kind: Awaited<ReturnType<typeof kindOf>>; address: string | null } | null>(null);
  useEffect(() => {
    if (!file) return;
    let address: string | null = null;
    let isHere = true;
    void kindOf(file).then((kind) => {
      if (!isHere) return;
      // As the picture that it is and as nothing else.
      if (kind && kind !== "pdf") address = URL.createObjectURL(new Blob([file], { type: kind }));
      setShown({ kind, address });
    });
    return () => {
      isHere = false;
      if (address) URL.revokeObjectURL(address);
    };
  }, [file]);
  if (stored.error)
    return (
      <Failed title="The file can't be shown now." onRetry={stored.retry}>
        <p>{wordsOf(stored.error)}</p>
      </Failed>
    );
  if (!file || !shown) return <Loading>Reading the file</Loading>;
  if (shown.kind === "pdf") return <PdfViewer title={name} file={file} />;
  return shown.address ? (
    <img className={styles.picture} src={shown.address} alt={name} />
  ) : (
    <p>This kind of file isn't shown here. The Windows app opens it.</p>
  );
}
