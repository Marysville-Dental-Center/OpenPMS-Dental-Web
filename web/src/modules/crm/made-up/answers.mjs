// SPDX-License-Identifier: AGPL-3.0-or-later
// The CRM for the made-up web server (dev/world.mjs).
import { File, pass, refuse, routes } from "../../../../dev/world.mjs";
import { makeCrm } from "./crm.mjs";

export const rights = [
  "CommContacts",
  "TextMessageView",
  "TextMessageSend",
  "PatientEdit",
  "CommlogEdit",
  "CallRecordingListen",
];
export const looks = [
  "/crm",
  "/crm?view=closed",
  "/crm?tab=Lead",
  "/crm?tab=calls",
  "/crm?tab=voicemail",
  "/crm?tab=sync",
  "/crm?contact=83",
  "/crm?contact=90",
];

/** Two seconds of a quiet tone. */
function tone() {
  const [rate, seconds] = [8000, 2];
  const data = Buffer.alloc(rate * seconds, 128).map(
    (_, at) => 128 + Math.round(20 * Math.sin((at * 440 * 2 * Math.PI) / rate)),
  );
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** The texts of the CRM alone: Workflow has all templates. */
const isOfWorkflow = (name, { nums: [number], given }) =>
  name.includes("/workflow/templates") && (name.startsWith("GET") ? !given.Channel : number > 2);

export function begin() {
  const crm = makeCrm({ refuse, sound: () => new File("audio/wav", tone()) });
  return routes(
    Object.fromEntries(
      Object.entries(crm.routes).map(([name, answer]) => [
        name,
        (asked) => (isOfWorkflow(name, asked) ? pass : answer({ ...asked, user: asked.session.user.UserNum })),
      ]),
    ),
  );
}
