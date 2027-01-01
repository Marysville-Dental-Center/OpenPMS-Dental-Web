// SPDX-License-Identifier: AGPL-3.0-or-later
// Why a message didn't go, or wasn't saved.
import { ApiError } from "../../../api/client";
import { troubleOf } from "../../../app/problems";

const reasons: Record<string, string> = {
  invalid_address: "One of the addresses can't be written to. Look at To, CC and BCC.",
  address_not_ready:
    "The address in From has no password or sign-in that works. Whoever looks after Setup can enter it, and you can for your own address. Or choose another address.",
  attachment_missing: "The file of an attachment isn't there any more. Remove it, and add it again.",
  attachment_unreadable: "No picture can be made of one of the images. Remove it, or attach it as a file.",
  image_missing: "A picture of the message, or of its autograph, is missing among the practice's e-mail pictures.",
  ccd_needs_direct:
    "The email has a summary of care attachment which may contain sensitive patient data. Use Direct Message instead.",
  recipient_not_trusted:
    "No valid certificate could be located for the address in To, so the message can't be encrypted for it. Nothing was sent.",
  direct_one_recipient: "Multiple recipient addresses not allowed for direct messaging.",
  no_signing_certificate: "The address in From has no certificate to sign with any more.",
  sending_limit:
    "The mail service takes no more messages from this address for now. Try again later, or choose another address.",
  store_unavailable: "The practice's file store doesn't answer. Try again in a moment.",
  file_too_large: "The file is larger than the practice's file store takes.",
  empty_file: "The file is empty.",
  hash_mismatch: "The file didn't arrive whole. Try again.",
  files_not_accepted: "The practice's file store takes no files from here.",
  request_too_large: "The file is too large.",
  no_raw_message: "Email message no longer contains original raw message.",
};

export function wordsOf(error: unknown): string {
  const known = error instanceof ApiError ? reasons[error.code] : undefined;
  if (known) return known;
  const { title, text } = troubleOf(error);
  return [title, text]
    .filter(Boolean)
    .map((words) => (/[.?!]$/.test(words) ? words : `${words}.`))
    .join(" ");
}

export const inDoubt =
  "No answer came, so the message may have gone. Press Send again without changing it: it is never sent twice.";
export const openSave = "No answer came, so it may have been saved. Press it again to find out.";

const how = { changed: "changed", sent: "sent", deleted: "deleted" } as const;
export const takenWords = (what: keyof typeof how): string =>
  `This message was ${how[what]} on another computer since you opened it. Yours was neither saved nor sent.`;
