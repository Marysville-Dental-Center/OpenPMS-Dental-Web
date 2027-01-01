// SPDX-License-Identifier: AGPL-3.0-or-later
// Treatment Plan for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { treatmentPlanAnswers, treatmentPlanLists } from "./plans.mjs";

export const lists = treatmentPlanLists;
export const rights = [
  "ArchivedPatientSelect",
  "PredeterminationDecide",
  "ProcTPEditFee",
  "TPModule",
  "TreatPlanEdit",
  "TreatPlanPresenterEdit",
  "TreatPlanSign",
];
export const features = [
  ["/procedurelogs", "ProcedurePicks"],
  ["/sheets/Fill", "TreatPlanPaper"],
  ["/treatplans", "SaveAsShown"],
];
export const without = {
  "Fran Dummy": ["ArchivedPatientSelect", "PredeterminationDecide", "ProcTPEditFee", "TreatPlanPresenterEdit"],
};
export const looks = [
  ...[912, 913, 914, 915].map((number) => `/patients/${number}/treatment-plan`),
  "/treatment-plans/5522/sign",
  "/treatment-plans/5510/sign",
];

/** What the API tells of a save: one for each record, so a plan that is deleted is one for itself and one for each row. */
const told = ({ method, path }) =>
  method === "DELETE" && path.startsWith("/treatplans/")
    ? ["proctp.deleted", "proctp.deleted", "treatplan.deleted", "document.updated"]
    : ["treatplan.updated", "procedure.updated"];

/** As with the API, a save tells of its changes before its own answer comes, and the answer has the page's screen in it. */
export const begin = ({ patients, change, screen }) => {
  const answers = patterns(treatmentPlanAnswers(patients, refuse));
  return async (asked) => {
    if (asked.path.startsWith("/workflow/") && asked.request.headers["openpms-screen"])
      throw refuse(422, "screen_not_offered", "This save doesn't answer with that screen");
    const made = await answers(asked);
    if (!made || asked.method === "GET" || asked.path.startsWith("/workflow/")) return made;
    const [name, query] = (asked.request.headers["openpms-screen"] ?? "").split("?");
    const PatNum = Number(new URLSearchParams(query).get("PatNum"));
    if (!PatNum) return made;
    for (const Type of told(asked)) change({ Type, PatNum });
    if (name !== "getTreatPlanModule") return made;
    await new Promise((done) => setTimeout(done, 150));
    const path = `/treatplanmodules/${PatNum}`;
    const now = await answers({ ...asked, method: "GET", path, query: new URLSearchParams(query) });
    return { ...made, body: { ...made.body, ...screen(asked.request, name, () => now.body) } };
  };
};
