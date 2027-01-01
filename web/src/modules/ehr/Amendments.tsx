// SPDX-License-Identifier: AGPL-3.0-or-later
// Amendments: what somebody asked to have changed in the record, whether it was accepted, and the scanned request.
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { useApi } from "../../app/data";
import { useFile } from "../../app/files";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { Status } from "../../ui/Mark";
import { Panel, Section } from "../../ui/Panel";
import { PdfViewer } from "../../ui/PdfViewer";
import { Loading } from "../../ui/States";
import styles from "./Ehr.module.css";
import { type Amendment, amendmentState, choicesOf, sources } from "./ehr";
import { useWhen, WhenField } from "./fields";
import { PartCard } from "./PartCard";
import { NotYet, RecordPanel } from "./RecordPanel";
import { wordsFor } from "./words";

/** A scan that waits for Save, with the version of the amendment to which it was chosen. */
interface Chosen {
  name: string;
  Body: Promise<FormData | null>;
  etag: string | null | undefined;
}

const title = "Edit Amendment";
const none: readonly Amendment[] = [];
const states = [
  { value: "Unknown", text: "Requested" },
  { value: "Yes", text: "Accepted" },
  { value: "No", text: "Denied" },
] as const;

export function Amendments({ PatNum }: { PatNum: number }) {
  const { open, close } = useSidePanel();
  const when = useWhen();
  const answer = useApi(
    "listEhrAmendments",
    { Query: { PatNum, Limit: 1000 } },
    { old: { types: ["ehramendment.*"], PatNum } },
  );
  const rows = (answer.data?.data.Items ?? none).toSorted((one, other) =>
    (other.DateTRequest ?? "").localeCompare(one.DateTRequest ?? ""),
  );
  const openOne = (EhrAmendmentNum: number | null) =>
    void open(
      <AmendmentPanel
        PatNum={PatNum}
        EhrAmendmentNum={EhrAmendmentNum}
        onChanged={() => void answer.refetch({ cancelRefetch: false })}
        onClose={close}
      />,
      { name: `amendment ${EhrAmendmentNum ?? "new"}` },
    );
  return (
    <PartCard
      title="Amendments"
      answer={answer}
      rows={rows}
      keyOf={(one) => one.EhrAmendmentNum ?? 0}
      nameOf={(one) => one.Description || "amendment"}
      onOpen={(one) => openOne(one.EhrAmendmentNum ?? 0)}
      add={{ onPress: () => openOne(null) }}
      empty="Nobody has asked for an amendment yet."
      columns={[
        { head: "Entry Date", show: (one) => when(one.DateTRequest).split(" ")[0] || "No date" },
        {
          head: "Status",
          show: (one) => <Status kind={amendmentState(one).kind}>{amendmentState(one).text}</Status>,
        },
        { head: "Source", show: (one) => [one.Source, one.SourceName].filter(Boolean).join(", ") },
        { head: "Description", show: (one) => one.Description },
        { head: "Scanned", show: (one) => (one.FileName ? "Yes" : "") },
      ]}
    />
  );
}

async function sha256(file: Blob): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  return [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The request and its file, made once for a file, so that sending it again never makes two. */
export async function scanForm(file: File): Promise<FormData> {
  const Extension = /\.[^.]+$/.exec(file.name)?.[0].toLowerCase() ?? "";
  const form = new FormData();
  const Scan = { Extension, FileKey: crypto.randomUUID(), Sha256: await sha256(file) };
  form.append("Scan", new Blob([JSON.stringify(Scan)], { type: "application/json" }));
  form.append("File", file);
  return form;
}

function AmendmentPanel({
  PatNum,
  EhrAmendmentNum,
  onChanged,
  onClose,
}: {
  PatNum: number;
  EhrAmendmentNum: number | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  /** One that was new here and is stored by now, because its file couldn't be. */
  const [created, setCreated] = useState<number | null>(null);
  const number = EhrAmendmentNum ?? created;
  const isNew = number === null;
  const Path = { EhrAmendmentNum: number ?? 0 };
  const answer = useApi("getEhrAmendment", { Path }, { isOn: !isNew, old: { types: ["ehramendment.*"], PatNum } });
  const create = useSave("createEhrAmendment");
  const update = useSave("updateEhrAmendment");
  const remove = useSave("deleteEhrAmendment");
  const attach = useSave("saveEhrAmendmentFile");
  const detach = useSave("deleteEhrAmendmentFile");
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [isShown, setShown] = useState(false);
  const [trouble, setTrouble] = useState("");
  const one = answer.data?.data;
  if (!isNew && !one)
    return <NotYet title={title} error={answer.error} onRetry={() => void answer.refetch()} onClose={onClose} />;
  const readAgain = () => {
    onChanged();
    if (!isNew) void answer.refetch();
  };
  if (isShown && number) return <Scan EhrAmendmentNum={number} onBack={() => setShown(false)} onClose={onClose} />;
  const drop = async () => {
    const isYes = await ask({
      title: "Delete the scan?",
      text: "The amendment stays. Its file is deleted.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return;
    // newest: nothing is typed for it, the row is what one sees
    const gone = await detach.save({ Path }, { etag: answer.data?.etag });
    setTrouble(gone.ok ? "" : wordsFor(gone.error));
    readAgain();
  };
  return (
    <RecordPanel
      // What was typed is stored by then; the panel goes on with the record.
      key={number ?? "new"}
      title={title}
      isNew={isNew}
      answer={answer}
      hasMore={chosen !== null && "apart"}
      fieldsOf={(one) => ({
        Source: one?.Source ?? ("Patient" as const),
        SourceName: one?.SourceName ?? "",
        Description: one?.Description ?? "",
        IsAccepted: one?.IsAccepted ?? ("Unknown" as const),
        DateTRequest: one?.DateTRequest ?? null,
        DateTAcceptDeny: one?.DateTAcceptDeny ?? null,
      })}
      check={(mine) => ({
        SourceName: mine.SourceName ? null : "Please input a source name.",
        Description: mine.Description ? null : "Please input an amendment description.",
      })}
      send={(mine, changes, etag) => {
        // Without a time of its own it is now, which the API knows better.
        const { DateTRequest, DateTAcceptDeny, ...others } = mine;
        const Body = {
          PatNum,
          ...others,
          ...(DateTRequest && { DateTRequest }),
          ...(DateTAcceptDeny && { DateTAcceptDeny }),
        };
        if (isNew) return create.save({ Body });
        return update.save({ Path, Body: changes }, { etag });
      }}
      then={async (saved) => {
        if (!chosen) return null;
        const { EhrAmendmentNum: stored = 0 } = saved.data as Amendment;
        const Body = await chosen.Body;
        // Alone, the file goes with the version to which it was chosen: a colleague may have put in another one since.
        const etag = saved.data === one ? (chosen.etag ?? saved.etag) : saved.etag;
        const sent = Body && (await attach.save({ Path: { EhrAmendmentNum: stored }, Body }, { etag }));
        if (sent?.ok) return null;
        // Saving again is meant for what is there now, so that is read before anybody is told. Without a colleague's change it is the same save.
        const isOld = sent && sent.error instanceof ApiError && sent.error.status === 412;
        const now = isOld && !isNew ? await answer.refetch() : null;
        setChosen({ ...chosen, etag: now?.data?.etag ?? etag });
        const why = sent ? wordsFor(sent.error) : "The file can't be read. Choose it again.";
        setTrouble(`The amendment is saved, but not its scan. ${why}`);
        // From now on it is no new one, or saving again would make a second.
        if (isNew) setCreated(stored);
        return "The scan isn't saved yet.";
      }}
      remove={{ text: "The amendment is deleted with its scan.", send: (etag) => remove.save({ Path }, { etag }) }}
      onChanged={onChanged}
      onClose={onClose}
    >
      {({ mine, faults, set, take }, readOnly) => (
        <>
          {trouble && <Bar kind="danger">{trouble}</Bar>}
          <Fields>
            <ChoiceField
              label="Source"
              value={mine.Source}
              choices={choicesOf(sources)}
              readOnly={readOnly}
              onChange={(Source) => set({ Source })}
            />
            <TextField
              label="Source Name"
              value={mine.SourceName}
              fault={faults.SourceName}
              readOnly={readOnly}
              onChange={(SourceName) => set({ SourceName })}
            />
            <NoteField
              label="Description/Location"
              value={mine.Description}
              fault={faults.Description}
              readOnly={readOnly}
              onChange={(Description) => set({ Description })}
            />
            <ChoiceField
              label="Status"
              value={mine.IsAccepted}
              choices={states}
              readOnly={readOnly}
              onChange={(IsAccepted) => set({ IsAccepted })}
            />
          </Fields>
          <Fields>
            <WhenField
              label="Date Requested"
              value={mine.DateTRequest}
              readOnly={readOnly}
              fault={faults.DateTRequest}
              onChange={take("DateTRequest")}
            />
            <WhenField
              label="Date Accepted/Denied"
              value={mine.DateTAcceptDeny}
              readOnly={readOnly}
              fault={faults.DateTAcceptDeny}
              onChange={take("DateTAcceptDeny")}
            />
          </Fields>
          {isNew && <p className={styles.quiet}>Dates that are left empty are set to now.</p>}
          <Section title="Scan">
            <p>
              {chosen
                ? `${chosen.name} goes with Save.`
                : one?.FileName
                  ? "An amendment has been scanned."
                  : "Nothing is scanned yet."}
            </p>
            <div className={styles.line}>
              {one?.FileName && <Button onPress={() => setShown(true)}>View</Button>}
              <Button onPress={() => input.current?.click()}>{one?.FileName ? "Replace" : "Add a file"}</Button>
              {one?.FileName && !chosen && (
                <Button kind="subtle" icon="delete" busy={detach.isSaving} onPress={() => void drop()}>
                  Delete the scan
                </Button>
              )}
              {chosen && (
                <Button kind="subtle" onPress={() => setChosen(null)}>
                  Leave it out
                </Button>
              )}
              <input
                ref={input}
                type="file"
                hidden
                aria-label="File of the request"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  // newest: it is kept with the file from the moment when that is chosen
                  if (file)
                    setChosen({ name: file.name, Body: scanForm(file).catch(() => null), etag: answer.data?.etag });
                  event.target.value = "";
                }}
              />
            </div>
          </Section>
        </>
      )}
    </RecordPanel>
  );
}

function Scan({
  EhrAmendmentNum,
  onBack,
  onClose,
}: {
  EhrAmendmentNum: number;
  onBack: () => void;
  onClose: () => void;
}) {
  const { file, error, retry } = useFile("getEhrAmendmentFile", { Path: { EhrAmendmentNum } });
  const [picture, setPicture] = useState<string | null>(null);
  const [isPdf, setPdf] = useState<boolean | null>(null);
  useEffect(() => {
    if (!file) return;
    let isHere = true;
    let made: string | undefined;
    void file
      .slice(0, 5)
      .text()
      .then((begin) => {
        if (!isHere) return;
        setPdf(begin === "%PDF-");
        if (begin !== "%PDF-") {
          made = URL.createObjectURL(file);
          setPicture(made);
        }
      });
    return () => {
      isHere = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [file]);
  return (
    <Panel title="Scan of the Amendment" isWide buttons={<Button onPress={onBack}>Back</Button>} onClose={onClose}>
      {error ? (
        <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
          {`${troubleOf(error).title}.`}
        </Bar>
      ) : !file || isPdf === null ? (
        <Loading>Reading the scan</Loading>
      ) : isPdf ? (
        <PdfViewer title="Scan of the amendment" file={file} />
      ) : (
        picture && <img className={styles.picture} src={picture} alt="Scan of the amendment" />
      )}
    </Panel>
  );
}
