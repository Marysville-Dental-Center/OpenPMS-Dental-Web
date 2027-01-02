// SPDX-License-Identifier: AGPL-3.0-or-later
// A questionnaire that a patient filled out before there were sheets: its questions with the answers. An answer can be changed, each by itself,
// and the whole deleted. New ones are made as sheets and eForms.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { screensNow, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading, Nothing } from "../../../ui/States";
import styles from "../claims/Claim.module.css";
import { wordsOf } from "../claims/FinalizePayment";
import { screensOf } from "../claims/saves";
import { date, withLines } from "../words";

const title = "Questionnaire";
type Question = Schemas["Question"];

export function Questionnaire({ FormPatNum, onClose }: { FormPatNum: number; onClose: () => void }) {
  const inputs = { Path: { FormPatNum } };
  const { data, error, refetch } = useApi("getFormPat", inputs);
  const memory = useQueryClient();
  const ask = useAsk();
  const tell = useTell();
  const { save: remove, isSaving } = useSave("deleteFormPat");
  const [editing, setEditing] = useState<number | null>(null);
  const [trouble, setTrouble] = useState("");
  if (!data) {
    const isGone = error instanceof ApiError && error.status === 404;
    return (
      <Panel title={title} onClose={onClose}>
        {error ? (
          <Failed
            title={isGone ? "This questionnaire has been deleted." : "The questionnaire cannot be shown now."}
            {...(!isGone && { onRetry: () => void refetch() })}
          >
            {!isGone && <p>{wordsOf(error)}</p>}
          </Failed>
        ) : (
          <Loading />
        )}
      </Panel>
    );
  }
  const { FormDateTime, Questions = [] } = data.data;
  const drop = async () => {
    setTrouble("");
    const text = "Its questions and answers are deleted with it.";
    if (!(await ask({ title: "Delete this questionnaire?", text, yes: "Delete", isDanger: true }))) return;
    const saved = await remove(inputs, {
      ...(data.etag && { etag: data.etag }),
      deletes: screensNow(memory, ["getFormPat"]),
      screens: screensOf(memory, "getAccountModule"),
    });
    if (!saved.ok) return setTrouble(wordsOf(saved.error));
    tell({ kind: "done", text: "The questionnaire was deleted." });
    onClose();
  };
  return (
    <Panel
      title={title}
      about={date(FormDateTime?.slice(0, 10))}
      isWide
      onClose={onClose}
      isSaving={isSaving}
      message={
        trouble && (
          <Bar kind="danger" onClose={() => setTrouble("")}>
            {trouble}
          </Bar>
        )
      }
      buttons={
        <Button kind="danger" {...(editing !== null && { why: "Save or cancel the answer first." })} onPress={drop}>
          Delete
        </Button>
      }
    >
      <div className={styles.panel}>
        {Questions.length === 0 ? (
          <Nothing>It has no questions.</Nothing>
        ) : (
          <table className={styles.estimate}>
            <caption className="only-read">Questions and answers</caption>
            <thead>
              <tr>
                <th scope="col">Question</th>
                <th scope="col">Answer</th>
              </tr>
            </thead>
            <tbody>
              {Questions.map((one) => (
                <Row
                  key={one.QuestionNum}
                  question={one}
                  isEdited={one.QuestionNum === editing}
                  // One at a time: each is a save of its own.
                  {...(editing === null && { onEdit: () => setEditing(one.QuestionNum ?? null) })}
                  onEnd={(isSaved) => {
                    setEditing(null);
                    if (isSaved) void refetch();
                  }}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Panel>
  );
}

function Row({
  question: { QuestionNum = 0, Description = "", Answer = "" },
  isEdited,
  onEdit,
  onEnd,
}: {
  question: Question;
  isEdited: boolean;
  onEdit?: () => void;
  onEnd: (isSaved: boolean) => void;
}) {
  return (
    <tr onDoubleClick={onEdit}>
      <th scope="row">{withLines(Description)}</th>
      <td>
        {isEdited ? (
          <StoredAnswer QuestionNum={QuestionNum} label={Description} onEnd={onEnd} />
        ) : (
          <>
            {withLines(Answer)}{" "}
            <Button
              kind="subtle"
              icon="edit"
              iconOnly
              {...(!onEdit && { why: "Save or cancel the other answer first." })}
              {...(onEdit && { onPress: onEdit })}
            >
              {`Edit the answer to: ${Description}`}
            </Button>
          </>
        )}
      </td>
    </tr>
  );
}

interface Editing {
  label: string;
  onEnd: (isSaved: boolean) => void;
}
const answerOf = ({ Answer }: Question) => ({ Answer: withLines(Answer ?? "") });

/** It is read anew: the list has no version of the single answer. */
function StoredAnswer({ QuestionNum, ...given }: Editing & { QuestionNum: number }) {
  const { data, error, refetch } = useApi("getQuestion", { Path: { QuestionNum } });
  const readAgain = async () => {
    const now = await refetch();
    if (now.error instanceof ApiError && now.error.status === 404) return null;
    return now.data && !now.isError ? { fields: answerOf(now.data.data), etag: now.data.etag ?? undefined } : undefined;
  };
  if (data)
    return (
      <AnswerForm
        {...given}
        QuestionNum={QuestionNum}
        stored={{ fields: answerOf(data.data), etag: data.etag ?? undefined }}
        readAgain={readAgain}
      />
    );
  if (!error) return <Loading />;
  return (
    <Failed title="The answer cannot be changed now." onRetry={() => void refetch()}>
      <p>{wordsOf(error)}</p>
      <Button onPress={() => given.onEnd(false)}>Cancel</Button>
    </Failed>
  );
}

function AnswerForm({
  QuestionNum,
  label,
  stored,
  readAgain,
  onEnd,
}: Editing & { QuestionNum: number } & Pick<
    Parameters<typeof useForm<{ Answer: string }>>[0],
    "stored" | "readAgain"
  >) {
  const { save } = useSave("updateQuestion");
  const form = useForm<{ Answer: string }>({
    stored,
    isNew: false,
    check: () => ({}),
    send: ({ Answer }, _, etag) => save({ Path: { QuestionNum }, Body: { Answer } }, { ...(etag && { etag }) }),
    readAgain,
    words: wordsOf,
  });
  const store = async () => {
    if (await form.save()) onEnd(true);
  };
  return (
    <div className={styles.panel}>
      {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      <NoteField label={label} labelHidden rows={3} value={form.mine.Answer} onChange={form.take("Answer")} />
      <div className={styles.buttons}>
        <Button kind="primary" busy={form.isSaving} onPress={() => void store()}>
          Save Answer
        </Button>
        <Button onPress={() => onEnd(false)}>Cancel</Button>
      </div>
    </div>
  );
}
