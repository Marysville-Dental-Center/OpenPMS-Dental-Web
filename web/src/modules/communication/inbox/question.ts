// SPDX-License-Identifier: AGPL-3.0-or-later
// What the inbox asks for: one box of one address, its days, what is searched for, and what is left out (MailboxQuestion of the Windows app).
import type { Operations, Schemas } from "../../../api/types";
import { addDays, type Day } from "../../../ui/dates";
import { isEverySource, type Source } from "./rows";

export type Box = "Inbox" | "Sent";
export type Body = Operations["searchEmailMessages"]["Body"];
export type Row = Schemas["EmailMessageSearchRow"];

/** What stands in the fields, and what of it was asked for with Search. It is never kept, and never in the address of the page. */
export interface Search {
  text: string;
  address: string;
  PatNum: number | null;
  from: Day | null;
  to: Day | null;
  hasAttachments: boolean;
}
export interface Left {
  isHiddenShown: boolean;
  isFailedShown: boolean;
  sources: ReadonlySet<Source>;
}

/** So many come at once, and so many at the most. Who wants an older one searches. */
export const pageSize = 200;
export const most = 1000;

export const nothingSearched: Search = {
  text: "",
  address: "",
  PatNum: null,
  from: null,
  to: null,
  hasAttachments: false,
};
/** On opening: the last month. Until now, so that a message that comes after midnight shows too, and not until a day that stays. */
export const atFirst = (today: Day): Search => ({ ...nothingSearched, from: addDays(today, -31) });

export const isNothing = ({ text, address, PatNum, from, to, hasAttachments }: Search): boolean =>
  !text && !address && PatNum === null && from === null && to === null && !hasAttachments;

/** The answer of a save can't bring a list that was searched by words: it is read again. */
export const comesWithSaves = ({ Text, Address }: Body): boolean => !Text && !Address;

export function questionOf(EmailAddressNum: number | null, box: Box, search: Search, left: Left, count: number): Body {
  const { text, address, PatNum, from, to, hasAttachments } = search;
  return {
    ...(EmailAddressNum !== null && { EmailAddressNum }),
    Box: box,
    ...(text && { Text: text }),
    ...(address && { Address: address }),
    ...(PatNum !== null && { PatNum }),
    ...(from && { DateStart: from }),
    ...(to && { DateEnd: to }),
    ...(hasAttachments && { HasAttachments: true }),
    ...(!left.isHiddenShown && { WithoutHidden: true }),
    ...(box === "Sent" && !left.isFailedShown && { WithoutFailed: true }),
    ...(box === "Sent" && !isEverySource(left.sources) && { MsgTypes: [...left.sources] }),
    Limit: count,
  };
}
