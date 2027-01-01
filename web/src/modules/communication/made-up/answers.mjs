// SPDX-License-Identifier: AGPL-3.0-or-later
// Communication, the commlog panel and e-mails for the made-up web server (dev/world.mjs).
import { File, patterns, refuse } from "../../../../dev/world.mjs";
import { communicationAnswers, lists } from "./communication.mjs";

export { lists };
export const rights = [
  "CallRecordingListen",
  "CommContacts",
  "CommlogCreate",
  "CommlogEdit",
  "EmailMessageDelete",
  "EmailSend",
  "TextMessageSend",
  "TextMessageView",
];
export const looks = [912, 1204, 105].map((number) => `/patients/${number}/communication`);

export const begin = ({ patients, change }) =>
  patterns(communicationAnswers(patients, refuse, change, (type, bytes) => new File(type, bytes)));
