// SPDX-License-Identifier: AGPL-3.0-or-later
// A session in a patient's hands, for the made-up web server (dev/pretend.mjs): what may be handed over, and what it answers then.

/** A path of operations.tsv, {TreatPlanNum} being a number or a word. */
const pattern = (path) => new RegExp(`^${path.replace(/\{\w+\}/g, "[^/]+")}$`);

/** The staff's way back, and the end. */
const always = new Set([
  "GET /app/session",
  "GET /app/signin",
  "POST /app/signin",
  "POST /app/signin/trial",
  "POST /app/signout",
]);

/** `list` is the text of operations.tsv. Gives null for what isn't to be handed over. */
export function handOf({ Save, Reads = [] }, list) {
  const operations = list
    .split(/\r?\n/)
    .map((line) => line.split("\t"))
    .filter((line) => line.length >= 4);
  const kindOf = (Method, Address) =>
    operations.find(([method, path]) => method === Method && pattern(path).test(Address.split("?")[0]))?.[3];
  if (!Save || kindOf(Save.Method, Save.Address) !== "save" || Reads.length > 20) return null;
  if (Reads.some((address) => !kindOf("GET", address))) return null;
  return {
    save: `${Save.Method} /api/v1${Save.Address}`,
    reads: new Set(Reads.map((address) => `GET /api/v1${address}`)),
  };
}

/** `name` is the method and the address with its query. */
export function isInHandsOf(hand, name, headers) {
  if (always.has(name.split("?")[0]) || hand.reads.has(name)) return true;
  // For the patient alone: nothing of the staff's page comes with it, and nobody else signs.
  const isAlone = !["openpms-screen", "openpms-sign-as", "openpms-sign-as-2"].some((one) => headers[one]);
  return name === hand.save && isAlone;
}
