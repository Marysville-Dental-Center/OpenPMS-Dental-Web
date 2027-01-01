// SPDX-License-Identifier: AGPL-3.0-or-later
// The message that was clicked, beside the list: the panel E-mail, and in Inbox it is marked as read once it is there.
import { useEffect, useRef } from "react";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { type Screen, useSave } from "../../../app/saving";
import type { Answering } from "../email/EmailRead";
import { InInbox } from "../email/hiding";
import { EmailViews } from "../panels/email-compose";
import { becomesRead } from "./rows";

const old = { types: ["emailmessage.*"] } as const;

export function Beside({
  EmailMessageNum,
  answering,
  marksRead,
  screens,
  onClose,
}: {
  EmailMessageNum: number;
  answering?: Answering | undefined;
  marksRead: boolean;
  /** The list, where the answer can bring it along. */
  screens: readonly Screen[];
  onClose: () => void;
}) {
  return (
    <>
      <InInbox value={true}>
        <EmailViews first={{ is: "stored", EmailMessageNum, answering }} onClose={onClose} />
      </InInbox>
      {marksRead && <MarkRead EmailMessageNum={EmailMessageNum} screens={screens} />}
    </>
  );
}

/** Waits for what the panel reads, which is the same. What it can't show isn't marked, and what somebody marks as unread later stays so. */
function MarkRead({ EmailMessageNum, screens }: { EmailMessageNum: number; screens: readonly Screen[] }) {
  // It may go twice, and nobody has to hear that it didn't: the row stays bold, and the next click tries again.
  const { save } = useSave("setEmailMessageRead", { hasOwnRule: true, isAside: true });
  const message = useApi(
    "getEmailMessage",
    { Path: { EmailMessageNum }, Query: { WithRaw: false } },
    { isOn: false, old },
  );
  const files = useApi("listEmailAttaches", { Query: { EmailMessageNum } }, { isOn: false, old });
  const { lists } = useLists("Userods", "EmailAddresses");
  const isDone = useRef(false);
  const isShown = message.data !== undefined && files.data !== undefined && lists !== undefined;
  const state = message.data?.data.SentOrReceived;
  useEffect(() => {
    if (!isShown || isDone.current) return;
    isDone.current = true;
    if (becomesRead(state)) void save({ Path: { EmailMessageNum }, Body: { Read: true } }, { screens });
  }, [isShown, state, save, EmailMessageNum, screens]);
  return null;
}
