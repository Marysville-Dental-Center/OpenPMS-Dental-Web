// SPDX-License-Identifier: AGPL-3.0-or-later
// One message to or from a payer, and the answer to it (docs/pages/claim-message.md).
import { type ReactNode, useState } from "react";
import type { Schemas } from "../../../api/types";
import { otherText, useBegun } from "../../../app/begun";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { useWhose } from "../../../app/whose";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts, PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { NoteField } from "../../../ui/Field";
import { useKeys } from "../../../ui/keys";
import { Status } from "../../../ui/Mark";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { ackText, kindText } from "../claims/history";
import { type Notes, notesToSave, printedNote, withoutSignIn } from "../claims/message";
import { useMessagePrint } from "../claims/useMessagePrint";
import { useWords } from "../lists";
import { momentOf, momentText } from "../moments";
import { Trouble, useGoToAccount, wordsFor } from "../parts";

type Transaction = Schemas["EtransEdit"];
type Message = Schemas["EtransWithText"];

export default function ClaimMessage({ number = 0 }: PageProps) {
  const answer = useApi("getEtransEdit", { Path: { EtransNum: number } });
  useWhose(answer.data?.data.Etrans.PatNum, null);
  const transaction = answer.data?.data;
  if (answer.error && !transaction) return <Trouble error={answer.error} onRetry={() => void answer.refetch()} />;
  if (!transaction) return <Loading>Loading the message</Loading>;
  // Notes that somebody else changed meanwhile are shown, unless something is typed here.
  return <Shown key={number} of={transaction} refetch={async () => void (await answer.refetch())} />;
}

const ackKind = (code: string | undefined) =>
  code?.trim() === "R" ? ("danger" as const) : code?.trim() === "A" ? ("good" as const) : ("plain" as const);

function Shown({ of, refetch }: { of: Transaction; refetch: () => Promise<void> }) {
  const { Etrans, Ack, Claim, IsClaimGone, HasErasNotListed } = of;
  const [typed, setTyped] = useState<Partial<Notes>>({});
  const [wrong, setWrong] = useState<string | null>(null);
  const notes: Notes = {
    message: typed.message ?? Etrans.Note ?? "",
    ...(Ack && { ack: typed.ack ?? Ack.Note ?? "" }),
  };
  /** The notes with their versions. */
  const { from, first, refused } = useBegun(Object.keys(typed).length > 0, {
    Etrans: { EtransNum: Etrans.EtransNum ?? 0, Note: Etrans.Note ?? "", ETag: Etrans.ETag },
    Ack: Ack && { EtransNum: Ack.EtransNum ?? 0, Note: Ack.Note ?? "", ETag: Ack.ETag },
  });
  const changed = notesToSave(from, { message: typed.message, ack: typed.ack });
  const theirs = (which: "Etrans" | "Ack", isTyped: boolean) =>
    isTyped && first[which]?.Note !== of[which]?.Note ? otherText(of[which]?.Note) : undefined;
  useUnsaved(changed.length > 0);
  const { save, isSaving } = useSave("updateEtransNote");
  const tell = useTell();
  const { words } = useWords();
  const goToAccount = useGoToAccount();
  const keep = async (notes = changed) => {
    setWrong(null);
    for (const { EtransNum, Note, etag } of notes) {
      const saved = await save({ Path: { EtransNum }, Body: { Note } }, { etag });
      if (!saved.ok) {
        refused(saved.error);
        setWrong(wordsFor(saved.error));
        await refetch();
        return;
      }
      const which = EtransNum === Etrans.EtransNum ? "message" : "ack";
      setTyped(({ [which]: _, ...others }) => others);
    }
    await refetch();
    if (notes === changed) setTyped({});
    tell({ kind: "done", text: "Saved." });
  };
  const confirm = useAsk();
  const { print, paper } = useMessagePrint();
  const [isPrinting, setPrinting] = useState(false);
  const putOnPaper = async () => {
    setWrong(null);
    setPrinting(true);
    try {
      if (!(await print(Etrans.EtransNum ?? 0)))
        return setWrong("No text is kept of this message. There is nothing to print.");
    } catch (error) {
      return setWrong(`Not printed. ${wordsFor(error)}`);
    } finally {
      setPrinting(false);
    }
    // Only a person knows whether paper came out. The note is the one that stands in the field (FormEtransEdit:141).
    const text = "The note of the message then begins with “Printed”.";
    if (await confirm({ title: "Did the message print?", text, yes: "Yes", no: "No" }))
      await keep(notesToSave(from, { message: printedNote(notes.message) }));
  };
  useKeys([{ keys: "Ctrl+S", does: "Save the notes", run: () => changed.length > 0 && void keep() }]);
  const code = (Ack ?? Etrans).AckCode;
  const isAnswer = Etrans.Etype === "StatusNotify_277";
  const title = [isAnswer ? "Claim status answer" : "Transmission", Claim?.CarrierName || Etrans.CarrierNameRaw]
    .filter(Boolean)
    .join(", ");
  return (
    <div className={styles.page}>
      {paper}
      <PageHead
        title={title}
        about={[kindText(Etrans.Etype ?? ""), momentText(momentOf(Etrans.DateTimeTrans))].filter(Boolean).join(" · ")}
        actions={
          <>
            <Button icon="print" busy={isPrinting} onPress={() => void putOnPaper()}>
              Print
            </Button>
            <Button
              kind="primary"
              busy={isSaving}
              why={changed.length === 0 ? "No note was changed." : undefined}
              onPress={() => void keep()}
            >
              Save
            </Button>
          </>
        }
      >
        {ackText(code ?? "") && <Status kind={ackKind(code)}>{ackText(code ?? "")}</Status>}
      </PageHead>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {HasErasNotListed && <Bar kind="warning">This file has insurance payments that are not in the list of ERAs.</Bar>}
      <div className={styles.sides}>
        <div className={styles.stack}>
          {Ack && (
            <Card title="Acknowledgement" icon="chat">
              <Facts
                facts={[
                  { name: "DateTime Ack", value: momentText(momentOf(Ack.DateTimeTrans)) },
                  { name: "AckCode", value: ackText(Ack.AckCode ?? "") || Ack.AckCode },
                ]}
              />
              <NoteField
                label="Note of the answer"
                rows={3}
                value={notes.ack ?? ""}
                hint={theirs("Ack", typed.ack !== undefined)}
                onChange={(ack) => setTyped({ ...typed, ack })}
              />
              <Text of={Ack} label="The answer as it came" />
            </Card>
          )}
          <Card title="Message Text" icon="letter">
            <Text of={Etrans} label="The message as it came" />
          </Card>
        </div>
        <div className={styles.stack}>
          <Card title="Message">
            <Facts
              facts={[
                { name: "Claim", value: <ClaimLine claim={Claim} isGone={IsClaimGone} /> },
                { name: "Carrier", value: Claim?.CarrierName || Etrans.CarrierNameRaw },
                { name: "Clearinghouse", value: words?.clearinghouse(Etrans.ClearingHouseNum ?? null) },
                { name: "DateTime Trans", value: momentText(momentOf(Etrans.DateTimeTrans)) },
                { name: "BatchNumber", value: Etrans.BatchNumber || "" },
                { name: "TransSetNum", value: Etrans.TransSetNum || "" },
                { name: "AckCode", value: ackText(Etrans.AckCode ?? "") || Etrans.AckCode },
                { name: "User", value: words?.user(Etrans.UserNum ?? null) },
              ]}
            />
            {Etrans.PatNum ? (
              <Button icon="account" onPress={() => goToAccount(Etrans.PatNum ?? null)}>
                Go to Account
              </Button>
            ) : null}
          </Card>
          <Card title="Note">
            <NoteField
              label="Note of the message"
              labelHidden
              value={notes.message}
              hint={theirs("Etrans", typed.message !== undefined)}
              onChange={(message) => setTyped({ ...typed, message })}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}

function ClaimLine({ claim, isGone }: { claim: Transaction["Claim"]; isGone: boolean }): ReactNode {
  if (claim) return <Link to={`/claims/${claim.ClaimNum}`}>{`Of ${shortDate(claim.DateService)}`}</Link>;
  return isGone ? "The claim is gone." : "None";
}

/** As it came. It scrolls in itself, also by key. */
const Text = ({ of: { MessageText }, label }: { of: Message; label: string }) =>
  MessageText ? (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a long text is scrolled with the keys
    <section className={styles.message} aria-label={label} tabIndex={0}>
      <pre>{withoutSignIn(MessageText)}</pre>
    </section>
  ) : (
    <p className={styles.quiet}>No text is kept.</p>
  );
