// SPDX-License-Identifier: AGPL-3.0-or-later
// New mail is fetched when the inbox opens, with another address and with Refresh (FormEmailInbox.ReceiveNewMail, TellDownloadFailed). What came
// shows by itself: the list follows the changes.
import { useCallback, useEffect, useRef, useState } from "react";
import type { ListRows } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";

type EmailAddress = ListRows["EmailAddresses"];

/** As Setup says them (modules/setup/manage/emailRules.ts). */
const faults: Readonly<Record<string, string>> = {
  sign_in_needed: "a sign-in is needed",
  password_refused: "the password was refused",
  read_access_not_granted: "reading wasn't allowed at the sign-in",
  server_unreachable: "the mail server didn't answer",
  certificate_not_trusted: "the mail server's certificate isn't trusted",
  mail_service_error: "the mail service had an error",
};
/** So long the page waits for what came. After that it goes on without it, and the messages show as they come. In seconds. */
const wait = 30;

export function useNewMail(address: EmailAddress | undefined): { fetchNow: () => void; isFetching: boolean } {
  const tell = useTell();
  const { isKnown, missingAny } = useRights();
  const blocked = missingAny(["EmailSend", "ChartModule"]);
  const mayFetch = isKnown && !blocked.needs && !blocked.why;
  const { save } = useSave("receiveEmailMessages", { hasOwnRule: true, isAside: true });
  const [fetching, setFetching] = useState<ReadonlySet<number>>(new Set());
  const going = useRef(new Set<number>());
  /** A failure is told once for an address, until it works again. */
  const warned = useRef(new Set<number>());
  const count = useRef(0);

  const receive = useCallback(
    async (EmailAddressNum: number, name: string) => {
      if (going.current.has(EmailAddressNum)) return;
      const note = (is: boolean) => {
        if (is) going.current.add(EmailAddressNum);
        else going.current.delete(EmailAddressNum);
        setFetching(new Set(going.current));
      };
      note(true);
      count.current += 1;
      const got = await save({ Body: { EmailAddressNum, WaitSeconds: wait } }, { act: count.current });
      note(false);
      if (got.ok && got.data.Status !== "Failed") {
        warned.current.delete(EmailAddressNum);
        return;
      }
      if (warned.current.has(EmailAddressNum)) return;
      warned.current.add(EmailAddressNum);
      const code = got.ok ? (got.data.Error ?? "") : "";
      const why = got.ok ? (faults[code] ?? (code || "the mail service had an error")) : troubleOf(got.error).title;
      tell({ kind: "danger", text: `New email could not be downloaded for ${name}: ${why.replace(/\.$/, "")}.` });
    },
    [save, tell],
  );

  const { EmailAddressNum, CanReceive: canReceive = false, EmailUsername: name = "" } = address ?? {};
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (EmailAddressNum === undefined || !mayFetch || last.current === EmailAddressNum) return;
    last.current = EmailAddressNum;
    if (canReceive) void receive(EmailAddressNum, name);
  }, [EmailAddressNum, canReceive, name, mayFetch, receive]);

  const fetchNow = () => {
    if (EmailAddressNum === undefined || !mayFetch) return;
    if (canReceive) void receive(EmailAddressNum, name);
    else tell({ kind: "info", text: `${name} isn't set up to receive e-mail here.` });
  };
  return { fetchNow, isFetching: EmailAddressNum !== undefined && fetching.has(EmailAddressNum) };
}
