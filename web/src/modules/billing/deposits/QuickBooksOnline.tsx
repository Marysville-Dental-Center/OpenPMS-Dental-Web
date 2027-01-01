// SPDX-License-Identifier: AGPL-3.0-or-later
// A saved deposit slip on its way to QuickBooks Online, which the server sends, and one of which nobody knows whether it arrived (FormDepositEdit with
// .Routed, FormQBAccountSelect). It is never sent twice without a person who has looked there.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { codeOf, quickBooksWords, readAtIntuit } from "../../../app/quickBooksOnline";
import { screensNow, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { addDays, shortDate, useToday } from "../../../ui/dates";
import { Fields } from "../../../ui/Field";
import { showMoney, toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading, Nothing } from "../../../ui/States";
import styles from "../Billing.module.css";
import { momentOf, momentText } from "../moments";
import { Trouble } from "../parts";

type Sent = Schemas["DepositQuickBooksOnlineSend"];
const title = "QuickBooks Online";

interface Props {
  DepositNum: number;
  etag: string | null | undefined;
  /** It was sent before. */
  isSent: boolean;
  /** Of its last send nobody knows whether it arrived. */
  isInDoubt: boolean;
  onClose: () => void;
}

/** Two weeks before, so that somebody connects it again while a slip can still be sent (FormDepositEdit.WarnIfQboConnectionExpiresSoon). */
export function EndsSoon() {
  const today = useToday();
  const connection = useApi("getQuickBooksOnline", {}).data?.data;
  const end = connection?.State === "Connected" ? momentOf(connection.ExpiresAt)?.day : undefined;
  if (!end || end > addDays(today, 14)) return null;
  return (
    <Bar kind="warning">
      {`The QuickBooks Online connection expires on ${shortDate(end)}. Reconnect it in Accounting > Setup > QuickBooks Online.`}
    </Bar>
  );
}

export function QuickBooksOnline({ isInDoubt, ...given }: Props) {
  const [isAsked, setAsked] = useState(isInDoubt);
  return isAsked ? (
    <Settle DepositNum={given.DepositNum} onClose={given.onClose} />
  ) : (
    <Send {...given} onDoubt={() => setAsked(true)} />
  );
}

/** Whether it is sent stands on the slip and in the list. */
const shown = ["getDepositWhole", "getDepositList"] as const;

const again = {
  title: "Send it again?",
  text: "This deposit has already been sent to QuickBooks Online and should only be sent again if it is missing from your account. Continue?",
  yes: "Send again",
  isCareful: true,
};

function Send({ DepositNum, etag, isSent, onDoubt, onClose }: Omit<Props, "isInDoubt"> & { onDoubt: () => void }) {
  const ask = useAsk();
  const tell = useTell();
  const memory = useQueryClient();
  const connection = useApi("getQuickBooksOnline", {});
  const { lists, error, refetch } = useLists("Programs", "ProgramProperties");
  const { save, isSaving } = useSave("sendDepositToQuickBooksOnline", { record: "the deposit" });
  const [chosen, setChosen] = useState<{ into?: string | null; from?: string | null; class?: string | null }>({});
  const [trouble, setTrouble] = useState<string | null>(null);
  const program = lists?.Programs.find(({ ProgName }) => ProgName === "QuickBooksOnline");
  const offered = (name: string) =>
    readAtIntuit(
      lists?.ProgramProperties.find(
        (one) => one.ProgramNum === program?.ProgramNum && one.PropertyDesc === name && !one.ClinicNum,
      )?.PropertyValue,
    )
      .toSorted((one, other) => one.name.localeCompare(other.name, "en-US"))
      .map(({ id, name: text }) => ({ value: id, text }));
  const [deposits, income, classes] = [offered("Deposit Accounts"), offered("Income Accounts"), offered("Class Refs")];
  const into = chosen.into ?? deposits[0]?.value ?? null;
  const from = chosen.from ?? income[0]?.value ?? null;

  const go = async () => {
    setTrouble(null);
    if (!into || !from)
      return setTrouble(
        "Pick a deposit account and an income account. They are chosen in Accounting > Setup > QuickBooks Online.",
      );
    const send = (Confirm: "already_sent"[]) =>
      save(
        {
          Path: { DepositNum },
          Body: {
            DepositAccountID: into,
            IncomeAccountID: from,
            ...(chosen.class && { ClassID: chosen.class }),
            ...(Confirm.length > 0 && { Confirm }),
          },
        },
        { etag, screens: screensNow(memory, shown) },
      );
    if (isSent && !(await ask(again))) return;
    let saved = await send(isSent ? ["already_sent"] : []);
    // On another computer since this page was read.
    if (!saved.ok && codeOf(saved.error) === "confirm_required") {
      if (!(await ask(again))) return onClose();
      saved = await send(["already_sent"]);
    }
    if (!saved.ok) {
      if (codeOf(saved.error) === "quickbooks_send_in_doubt") return onDoubt();
      return setTrouble(quickBooksWords(saved.error));
    }
    const { State, IsClassMissing, Message } = saved.data;
    if (State === "InDoubt") return onDoubt();
    if (State === "Refused") return setTrouble(`QuickBooks Online didn't take it. ${Message ?? ""}`.trim());
    tell(
      State === "Sending"
        ? {
            kind: "info",
            text: "The deposit is still being sent to QuickBooks Online. Don't enter it there by hand: the list of deposits says what becomes of it.",
          }
        : IsClassMissing
          ? {
              kind: "warning",
              text: "Deposit sent successfully, but QuickBooks Online did not use the Class Ref selected. Make sure that Class Tracking is turned on in QuickBooks Online.",
            }
          : { kind: "done", text: "Deposit successfully sent to QuickBooks Online." },
    );
    onClose();
  };
  const wrong = connection.error ?? error;
  const state = connection.data?.data.State;
  const notNow =
    state === "NeedsReconnect"
      ? "QuickBooks Online needs to be reconnected in Accounting > Setup > QuickBooks Online."
      : state === "NotConnected"
        ? "QuickBooks Online is not connected. Connect it in Accounting > Setup > QuickBooks Online."
        : undefined;
  return (
    <Panel
      title={title}
      about="Send this deposit"
      onClose={onClose}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <Button
          kind="primary"
          busy={isSaving}
          why={!state || !lists ? "One moment: the connection is looked at." : notNow}
          onPress={() => void go()}
        >
          Send
        </Button>
      }
    >
      {wrong ? (
        codeOf(wrong) === "not_by_server" ? (
          <p>{quickBooksWords(wrong)}</p>
        ) : (
          <Trouble
            error={wrong}
            onRetry={() => {
              refetch();
              void connection.refetch();
            }}
          />
        )
      ) : !lists || !state ? (
        <Loading />
      ) : (
        <>
          {notNow && <Bar kind="warning">{notNow}</Bar>}
          <Fields>
            <PickField
              label="Deposit Account"
              value={into}
              choices={deposits}
              onChange={(next) => setChosen({ ...chosen, into: next })}
            />
            <PickField
              label="Income Account"
              value={from}
              choices={income}
              onChange={(next) => setChosen({ ...chosen, from: next })}
            />
            {classes.length > 0 && (
              <PickField
                label="Class"
                value={chosen.class ?? null}
                canBeNone
                choices={classes}
                onChange={(next) => setChosen({ ...chosen, class: next })}
              />
            )}
          </Fields>
          <p className={styles.quiet}>
            QuickBooks Online gets the date, the memo and the amount of each payment, and nothing of a patient.
          </p>
        </>
      )}
    </Panel>
  );
}

/** The server says "not since" of one without a time too, but nobody knows it then. */
const mayBeIt = ({ IsSinceSend, CreatedAt }: NonNullable<Sent["Found"]>[number]): boolean => IsSinceSend || !CreatedAt;

const noDoubt = "This deposit is no longer in doubt. Close this, and look at the list again.";

/** A person looks there, and says what there is. */
function Settle({ DepositNum, onClose }: Pick<Props, "DepositNum" | "onClose">) {
  const tell = useTell();
  const memory = useQueryClient();
  const [looked, setLooked] = useState<Sent | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isLooking, setLooking] = useState(true);
  const [notAsked, setNotAsked] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const { save, isSaving } = useSave("resolveDepositQuickBooksOnlineSend");
  const look = async () => {
    setLooking(true);
    setTrouble(null);
    setNotAsked(null);
    try {
      const inputs = { Path: { DepositNum }, Query: { Look: true } };
      const { data } = await read("getDepositQuickBooksOnlineSend", inputs);
      setLooked(data);
      const [only, ...others] = (data.Found ?? []).filter(mayBeIt);
      // It can only be that one (QuickBooksOnlineCalls.GetFoundID).
      setChosen(only?.IsSinceSend && others.length === 0 ? only.ID : null);
      if (data.State !== "InDoubt") setTrouble(noDoubt);
    } catch (error) {
      setNotAsked(quickBooksWords(error));
    } finally {
      setLooking(false);
    }
  };
  // Once, and not with each reading of this page: QuickBooks Online counts how often it is asked.
  const first = useRef<(() => Promise<void>) | null>(look);
  useEffect(() => {
    void first.current?.();
    first.current = null;
  }, []);
  const say = async (Outcome: "Created" | "NotCreated") => {
    const Body = { Outcome, ...(Outcome === "Created" && chosen && { QuickBooksID: chosen }) };
    const saved = await save({ Path: { DepositNum }, Body }, { screens: screensNow(memory, shown) });
    if (!saved.ok) return setTrouble(codeOf(saved.error) === "not_in_doubt" ? noDoubt : quickBooksWords(saved.error));
    tell({
      kind: "done",
      text:
        Outcome === "Created"
          ? "The deposit counts as sent to QuickBooks Online."
          : "The deposit counts as not sent. It can be sent again.",
    });
    onClose();
  };
  const found = looked?.Found ?? [];
  // Who says that it isn't there before the answer shows would have it sent a second time.
  const notYet = isLooking ? "One moment: QuickBooks Online is being asked." : undefined;
  return (
    <Panel
      title={title}
      about="Is this deposit there?"
      onClose={onClose}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} why={notYet} onPress={() => void say("Created")}>
            It is there
          </Button>
          <Button busy={isSaving} why={notYet} onPress={() => void say("NotCreated")}>
            It isn't there
          </Button>
        </>
      }
    >
      <p>
        No clear answer came when it was sent, so nobody knows whether QuickBooks Online has it. Look there before you
        answer: one that is sent again would be there twice.
      </p>
      {isLooking && !looked && <Loading />}
      {notAsked && <p>{`QuickBooks Online could not be asked. Look there yourself. ${notAsked}`}</p>}
      {!notAsked && looked && found.length === 0 && <Nothing>There is no deposit of this date and amount.</Nothing>}
      {found.length > 0 && (
        <fieldset className={styles.part}>
          <legend>Of the same date and amount. That they are alike proves nothing.</legend>
          {found.map((one) => {
            const text = [
              `$${showMoney(toCents(one.TotalAmt))}`,
              one.AccountName,
              one.Memo,
              one.CreatedAt && `made ${momentText(momentOf(one.CreatedAt))}`,
              one.IsSinceSend
                ? "since it was sent"
                : one.CreatedAt
                  ? "before it was sent: another one"
                  : "when it was made isn't known",
            ]
              .filter(Boolean)
              .join(", ");
            return mayBeIt(one) ? (
              <label key={one.ID}>
                <input type="radio" name="found" checked={chosen === one.ID} onChange={() => setChosen(one.ID)} />
                {` ${text}`}
              </label>
            ) : (
              <p key={one.ID}>{text}</p>
            );
          })}
        </fieldset>
      )}
      <div>
        <Button busy={isLooking} onPress={() => void look()}>
          Look again
        </Button>
      </div>
    </Panel>
  );
}
