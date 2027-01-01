// SPDX-License-Identifier: AGPL-3.0-or-later
// The messages as they are now, and what one does with them. What goes wrong is said, and nothing goes out again by itself.
import { useState } from "react";
import { useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { addDays, useToday } from "../../../ui/dates";
import { lightsOf, type Message, type NewMessage } from "./messages";

const none: readonly Message[] = [];

/** `days`: with the acknowledged ones of so many days; `null`: only what is open. */
export function useMessages(days: number | null) {
  const { lists, error, refetch } = useLists("SigElementDefs", "SigButDefs");
  const { session } = useSession();
  const today = useToday();
  const timeAt = useTimeAt();
  const tell = useTell();
  const answer = useApi(
    "listSigMessages",
    {
      Query:
        days === null
          ? { Acknowledged: false, Limit: 1000 }
          : { OpenOrSince: timeAt(addDays(today, 1 - days), 0), Limit: 1000 },
    },
    { keepsLast: true, old: { types: ["sigmessage.*"] } },
  );
  const { save: create, isSaving: isSending } = useSave("createSigMessage", { record: "the message" });
  const { save: ack, isSaving: isAcking } = useSave("ackSigMessages");
  const { save: ackButton, isSaving: isSwitching } = useSave("ackSigMessageButton");
  const [trouble, setTrouble] = useState<string | null>(null);
  const messages = answer.data?.data.Items ?? none;
  const elements = lists?.SigElementDefs ?? [];
  const settle = async (saved: { ok: true } | { ok: false; error: unknown }): Promise<boolean> => {
    setTrouble(saved.ok ? null : wordsFor(saved.error));
    await answer.refetch();
    return saved.ok;
  };
  return {
    isThere: lists !== undefined && answer.data !== undefined,
    error: lists && answer.data ? null : (error ?? answer.error),
    retry: () => {
      refetch();
      void answer.refetch();
    },
    messages,
    elements,
    lights: lights(),
    trouble,
    clearTrouble: () => setTrouble(null),
    isSending,
    isBusy: isAcking || isSwitching,
    send: async (Body: NewMessage) => {
      const isDone = await settle(await create({ Body }));
      if (isDone) tell({ kind: "done", text: "The message is sent." });
      return isDone;
    },
    ack: async (SigMessageNums: readonly number[]) =>
      SigMessageNums.length > 0 && (await settle(await ack({ Body: { SigMessageNums: [...SigMessageNums] } }))),
    /** Switches a light off: all that lit it, but nothing that came since the messages were read. */
    switchOff: async (ButtonIndex: number) => {
      const DateTime = answer.data?.data.ServerDateTime;
      return DateTime !== undefined && (await settle(await ackButton({ Body: { ButtonIndex, DateTime } })));
    },
  };
  function lights() {
    return lightsOf(messages, { defs: lists?.SigButDefs ?? [], elements, computer: session.Workstation.Name });
  }
}
export type Messages = ReturnType<typeof useMessages>;
