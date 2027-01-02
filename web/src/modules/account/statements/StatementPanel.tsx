// SPDX-License-Identifier: AGPL-3.0-or-later
// A statement, receipt or invoice: how it looks, and what stands on it. What is changed shows in the picture once it is saved, as the API
// draws it. One that was made just now and isn't kept is taken back when the panel closes.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useFile } from "../../../app/files";
import { useTell } from "../../../app/notice";
import { changedText } from "../../../app/ownSave";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import { isSameVersion } from "../../../app/version";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, Fields, NoteField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PdfViewer } from "../../../ui/PdfViewer";
import { Segments } from "../../../ui/Segments";
import { Empty, Failed, Loading } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import { useAccountLists } from "../lists";
import { NoFolder, useCsv } from "./csv";
import { EmailBox } from "./EmailBox";
import {
  type Edit,
  isSinceBalZero,
  modeEdit,
  modes,
  needsNewDocument,
  newDocumentQuestion,
  periodEdit,
  periods,
  rulesOf,
  sentEdit,
  statementFault,
  statementUpdate,
  superEdit,
  updateBody,
  withBox,
} from "./options";
import styles from "./Statements.module.css";
import { type Boxes, useStatementSaves } from "./saves";

type Window = Schemas["StatementEditWindow"];

export function StatementPanel({
  StatementNum,
  isFresh = false,
  opensEmail = false,
  onClose,
}: {
  StatementNum: number;
  /** Made just now: closed without Save, Print or E-mail it is taken back. */
  isFresh?: boolean;
  opensEmail?: boolean;
  onClose: () => void;
}) {
  const { data, error, refetch } = useApi("getStatementEdit", { Path: { StatementNum } });
  const window = data?.data;
  if (window) return <Form window={window} isFresh={isFresh} opensEmail={opensEmail} onClose={onClose} />;
  const isGone = error instanceof ApiError && error.status === 404 && error.code !== "operation_not_allowed";
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title="Statement" isWide onClose={onClose}>
      {isGone ? (
        <Empty title="The statement has been deleted" />
      ) : trouble ? (
        <Failed title="The statement cannot be shown now." request={trouble.request} onRetry={() => void refetch()}>
          <p>{[trouble.title, trouble.text].filter(Boolean).join(". ")}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

const noBoxes: Boxes = {};

function Form({
  window,
  isFresh,
  opensEmail,
  onClose,
}: {
  window: Window;
  isFresh: boolean;
  opensEmail: boolean;
  onClose: () => void;
}) {
  const { Statement: stored } = window;
  const StatementNum = stored.StatementNum ?? 0;
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const { missing, may, isKnown } = useRights();
  const saves = useStatementSaves();
  const { lists } = useAccountLists();
  const fileCsv = useCsv(lists);
  /** Its entries go into a file too, with Save, Print and E-mail. */
  const [withCsv, setWithCsv] = useState(false);
  const [edit, setEdit] = useState<Edit>({});
  /** The version on which somebody began to type. What comes later in the background shows, but it is not what they decided on. */
  const [begun, setBegun] = useState<string | null>(null);
  const [boxes, setBoxes] = useState(noBoxes);
  const [isKept, setKept] = useState(!isFresh);
  const [isMailing, setMailing] = useState(opensEmail);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isBusy, setBusy] = useState(false);
  const now = { ...stored, ...edit };
  const update = statementUpdate(stored, edit);
  const rules = rulesOf(stored, now, {
    guarantor: window.Guarantor,
    superHead: window.SuperHead,
    isFresh,
    hasSuperFamilies: lists?.isOn("ShowFeatureSuperfamilies") === true,
  });
  const isChanged = update !== undefined || wrong.size > 0;
  useUnsaved(isChanged);
  // Closing the panel takes a new one back.
  useUnsaved(!isKept, { isPutRight: true });

  const change = (more: Edit) => {
    setBegun((before) => before ?? stored.ETag);
    setEdit((before) => ({ ...before, ...more }));
  };
  const settle = (next: Edit = {}) => {
    setEdit(next);
    setBegun(null);
  };
  const note = (field: string, fault: string | null) =>
    setWrong((before) => {
      const next = new Set(before);
      if (fault === null) next.delete(field);
      else next.add(field);
      return next;
    });
  const failed = (error: unknown, isOther = false) => {
    const isOld = isOther || (error instanceof ApiError && error.status === 412);
    if (isOld) {
      saves.reread();
      // It is said now: saving again goes on from what shows then.
      setBegun(null);
    }
    setMessage({
      text: isOld
        ? changedText(
            error,
            "This statement",
            "Someone else changed this statement meanwhile. Please look at it and save again.",
          )
        : wordsOf(error),
      isDoubt: isInDoubt(error),
    });
    return false;
  };

  /** Its copy is made anew when there is one. */
  const draw = async (hasCopy: boolean): Promise<boolean> => {
    if (hasCopy) {
      const cleared = await saves.clear(StatementNum);
      if (!cleared.ok) return failed(cleared.error);
    }
    const drawn = await saves.draw(StatementNum, boxes);
    return drawn.ok || failed(drawn.error);
  };
  /** Saves what was changed. An archived copy shows the statement as it was, so it is made anew; of one that was sent, after a question. */
  const write = async (more: Edit = {}): Promise<boolean> => {
    const all = statementUpdate(stored, { ...edit, ...more });
    const fault = wrong.size > 0 ? "Please fix data entry errors first." : statementFault(edit);
    if (fault) {
      setMessage({ text: fault, isDoubt: false });
      return false;
    }
    if (!all) return true;
    let etag = begun ?? stored.ETag;
    const isArchived = needsNewDocument(stored, all);
    if (isArchived) {
      const question = { title: "Change the statement?", text: newDocumentQuestion, yes: "Change", isCareful: true };
      if (stored.IsSent && !(await ask(question))) return false;
      // Taking the copy away makes another version, so a colleague's change has to be seen before.
      try {
        if (!isSameVersion(await saves.versionOf(StatementNum), etag)) return failed(null, true);
      } catch (error) {
        return failed(error);
      }
      const cleared = await saves.clear(StatementNum);
      if (!cleared.ok) return failed(cleared.error);
      etag = cleared.etag;
    }
    const saved = await saves.update(StatementNum, updateBody({ ...now, ...more }, all), etag);
    if (!saved.ok) return failed(saved.error);
    settle();
    return isArchived ? draw(false) : true;
  };
  const during = async (act: () => Promise<boolean>): Promise<boolean> => {
    if (isBusy) return false;
    setMessage(null);
    setBusy(true);
    const isDone = await act();
    setBusy(false);
    if (isDone) setKept(true);
    return isDone;
  };
  /** The statement is saved all the same, and doesn't go out a second time for the sake of its file. */
  const exportCsv = async (): Promise<boolean> => {
    if (!withCsv) return true;
    try {
      await fileCsv(StatementNum, boxes.ExcludeTransfers === true);
      tell({ kind: "done", text: "The CSV file is among the patient's images." });
      setWithCsv(false);
      return true;
    } catch (error) {
      setMessage({
        text: `The statement is saved. The CSV file was not saved: ${error instanceof NoFolder ? error.message : wordsOf(error)}`,
        isDoubt: false,
      });
      return false;
    }
  };
  /** Saving files a copy of one that has none. */
  const save = () =>
    during(async () => (await write()) && (Boolean(stored.DocNum) || (await draw(false))) && (await exportCsv()));
  /** The copy that goes out is the statement as it is now. One that was sent, and an invoice, keep theirs. */
  const file = async (more: Edit = {}): Promise<boolean> => {
    const hasCopy = Boolean(stored.DocNum);
    if (!(await write(more))) return false;
    return hasCopy && (stored.IsSent || stored.IsInvoice || update !== undefined) ? true : draw(hasCopy);
  };
  /** Only once it went out does it count as sent. */
  const markSent = async (words = ""): Promise<boolean> => {
    if (stored.IsSent) return true;
    const marked = await saves.markSent(StatementNum);
    if (marked.ok) return true;
    settle({ IsSent: true });
    setMessage({ text: [words, wordsOf(marked.error)].filter(Boolean).join(" "), isDoubt: isInDoubt(marked.error) });
    return false;
  };
  const printed = () =>
    void during(async () => {
      const noted = await saves.logPrinted(StatementNum);
      return (await file()) && (await markSent()) && (noted.ok || failed(noted.error)) && (await exportCsv());
    });

  const close = async () => {
    if (!isKept) {
      const gone = await saves.takeBack(StatementNum);
      if (!gone.ok || gone.data.NotDeleted.length > 0)
        tell({
          kind: "danger",
          text: "The statement could not be deleted again, and stands in the account. Delete it there.",
        });
    }
    onClose();
  };
  const remove = async () => {
    if (
      !(await ask({ title: "Delete this statement?", text: "Delete this statement?", yes: "Delete", isDanger: true }))
    )
      return;
    await during(async () => {
      // The API takes no version there, so the page compares: what is deleted is what the question was about.
      if (!isSameVersion(await saves.versionOf(StatementNum), stored.ETag)) {
        saves.reread();
        setMessage({
          text: "Someone else changed this statement while the question stood here. Nothing was deleted. Look at it, then delete it if it still can go.",
          isDoubt: false,
        });
        return false;
      }
      const gone = await saves.remove(StatementNum);
      if (!gone.ok) return failed(gone.error);
      if (gone.data.NotDeleted.length > 0) {
        setMessage({ text: "It was not deleted, as its document could not be deleted.", isDoubt: false });
        return false;
      }
      tell({ kind: "done", text: "The statement was deleted." });
      onClose();
      return true;
    });
  };

  const name = now.IsInvoice ? "Invoice" : now.IsReceipt ? "Receipt" : "Statement";
  const box = (label: string, field: keyof Edit & keyof typeof now, readOnly = rules.isLocked) => (
    <CheckField
      label={label}
      checked={now[field] === true}
      readOnly={readOnly}
      onChange={(is) => change({ [field]: is })}
    />
  );
  const family = (label: string, field: "SinglePatient" | "Intermingled", canBe: boolean) => (
    <CheckField
      label={label}
      checked={now[field] === true}
      readOnly={!canBe}
      onChange={(is) => change(withBox({}, field, is))}
    />
  );
  const wasSent = stored.IsSent && stored.DocNum && !isMailing && now.IsSent;
  return (
    <Panel
      title={now.IsInvoice ? `Invoice #${StatementNum}` : name}
      isWide
      isSaving={isBusy}
      isUnsaved={isChanged}
      onSave={save}
      onClose={() => void close()}
      message={
        message && (
          <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
            {message.text}
          </Bar>
        )
      }
      buttons={
        <>
          <Button
            icon="mail"
            {...missing("EmailSend")}
            {...(wasSent && { why: "Statement has already been sent." })}
            pressed={isMailing}
            onPress={() => setMailing(!isMailing)}
          >
            E-mail
          </Button>
          {isKept && (
            <Button kind="danger" onPress={() => void remove()}>
              Delete
            </Button>
          )}
        </>
      }
    >
      <div className={styles.window}>
        <div className={styles.paper}>
          {isMailing && (
            <EmailBox
              statement={stored}
              why={isChanged ? "Save the changes first." : undefined}
              boxes={boxes}
              fileCsv={withCsv ? () => fileCsv(StatementNum, boxes.ExcludeTransfers === true) : undefined}
              fileIt={() => file({ Mode_: "Email" })}
              markSent={() => markSent("The e-mail was sent. Press Save to mark the statement as sent.")}
              onKept={() => setKept(true)}
              onSent={() => {
                setKept(true);
                setMailing(false);
              }}
              onClose={() => setMailing(false)}
            />
          )}
          {isChanged && <p className={styles.quiet}>The picture shows the statement as it is saved.</p>}
          <Paper
            // Another version is drawn anew.
            key={stored.ETag}
            StatementNum={StatementNum}
            isFiled={Boolean(stored.DocNum)}
            boxes={boxes}
            title={name}
            why={isChanged ? "Save the changes first." : undefined}
            onPrint={printed}
          />
        </div>
        <div className={styles.options}>
          {rules.isLocked && (
            <p className={styles.quiet}>It was sent, so it stays as it is. Take Sent away to change it.</p>
          )}
          <fieldset className={styles.field} disabled={rules.isLocked}>
            <span aria-hidden="true">Mode</span>
            <Segments
              label="Mode"
              value={now.Mode_ ?? "InPerson"}
              segments={modes}
              onChange={(Mode_) => change(modeEdit(Mode_))}
            />
          </fieldset>
          {rules.hasPeriod && (
            <>
              <Fields>
                <DateField
                  label="Start Date"
                  readOnly={rules.isLocked || isSinceBalZero(now)}
                  value={now.DateRangeFrom ?? null}
                  onChange={(DateRangeFrom, fault) => {
                    note("from", fault);
                    change({ DateRangeFrom });
                  }}
                />
                <DateField
                  label="End Date"
                  readOnly={rules.isLocked || isSinceBalZero(now)}
                  value={now.DateRangeTo ?? null}
                  onChange={(DateRangeTo, fault) => {
                    note("to", fault);
                    change({ DateRangeTo });
                  }}
                />
              </Fields>
              <div className={styles.periods}>
                {periods.map((one) => (
                  <Button
                    key={one.name}
                    why={rules.isLocked ? "It was sent." : undefined}
                    onPress={() => change(periodEdit(one, today))}
                  >
                    {one.name}
                  </Button>
                ))}
              </div>
              {box("All transactions since zero or negative balance", "ShowTransSinceBalZero")}
            </>
          )}
          <Section title="Contents">
            <div className={styles.boxes}>
              {rules.hasReceipt && box("Receipt", "IsReceipt")}
              {box("Hide payment options", "HidePayment")}
              {family("Single patient only", "SinglePatient", rules.canBeSingle)}
              {rules.hasIntermingled && family("Intermingle family", "Intermingled", rules.canBeIntermingled)}
              {rules.superFamily !== "none" && (
                <CheckField
                  label="Send to super family"
                  checked={Boolean(window.SuperHead && now.SuperFamily === window.SuperHead.PatNum)}
                  readOnly={rules.superFamily === "fixed"}
                  onChange={(is) => change(superEdit(is, stored, window.SuperHead?.PatNum ?? 0))}
                />
              )}
              {rules.hasLastName && (
                <CheckField
                  label="Include last name"
                  checked={boxes.IncludePatientLastName === true}
                  readOnly={Boolean(stored.DocNum)}
                  onChange={(IncludePatientLastName) => setBoxes((before) => ({ ...before, IncludePatientLastName }))}
                />
              )}
              {rules.hasTransfers && (
                <CheckField
                  label="Exclude transfers"
                  checked={boxes.ExcludeTransfers === true}
                  readOnly={Boolean(stored.DocNum)}
                  onChange={(ExcludeTransfers) => setBoxes((before) => ({ ...before, ExcludeTransfers }))}
                />
              )}
              {box("Service Date View", "IsServiceDateView", rules.isLocked || !rules.hasServiceDateView)}
              {isKnown && may("StatementCSV") && (
                <CheckField label="Export as CSV" checked={withCsv} onChange={setWithCsv} />
              )}
            </div>
          </Section>
          <NoteField
            kind="Statement"
            label="Note"
            rows={3}
            value={now.Note ?? ""}
            readOnly={rules.isLocked}
            onChange={(Note) => change({ Note })}
          />
          <NoteField
            kind="Statement"
            label="Bold Note"
            rows={2}
            value={now.NoteBold ?? ""}
            readOnly={rules.isLocked}
            onChange={(NoteBold) => change({ NoteBold })}
          />
          <Fields>
            <DateField
              label="Date"
              required
              readOnly={rules.isLocked}
              value={now.DateSent ?? null}
              onChange={(DateSent, fault) => {
                note("day", fault);
                change({ DateSent });
              }}
            />
          </Fields>
          <CheckField label="Sent" checked={now.IsSent === true} onChange={(is) => change(sentEdit(is, now))} />
          {stored.DocNum && (
            <p className={styles.quiet}>
              {[
                "The archived copy",
                window.Document?.DateCreated && `of ${shortDate(window.Document.DateCreated.slice(0, 10))}`,
                "is shown.",
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          )}
        </div>
      </div>
    </Panel>
  );
}

function Paper({
  StatementNum,
  isFiled,
  boxes,
  title,
  why,
  onPrint,
}: {
  StatementNum: number;
  isFiled: boolean;
  boxes: Boxes;
  title: string;
  why: string | undefined;
  onPrint: () => void;
}) {
  const { file, error, retry } = useFile("getStatementPdf", {
    Path: { StatementNum },
    Query: isFiled ? {} : { Fresh: true, ...boxes },
  });
  if (file) return <PdfViewer title={title} file={file} print={{ ...(why && { why }), onPrint }} />;
  if (!error) return <Loading>Drawing the statement...</Loading>;
  const trouble = troubleOf(error);
  return (
    <Failed title="The statement cannot be drawn now." request={trouble.request} onRetry={retry}>
      <p>{[trouble.title, trouble.text].filter(Boolean).join(". ")}</p>
    </Failed>
  );
}
