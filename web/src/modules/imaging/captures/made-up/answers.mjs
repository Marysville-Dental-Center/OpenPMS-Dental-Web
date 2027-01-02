// SPDX-License-Identifier: AGPL-3.0-or-later
// X-rays that wait for a person, for the made-up web server (dev/world.mjs). No sensor and no helper are behind them: the pictures are drawn, as
// all of Imaging (../../made-up/images.mjs). Each image shows one case of docs/helper.md, "Images that couldn't be filed".
import { needs, refuse } from "../../../../../dev/world.mjs";
import { imagesAnswer } from "../../made-up/images.mjs";

export const looks = ["/images/unassigned"];

const press = (text) =>
  `(() => { const one = [...document.querySelectorAll("button")].find((one) => one.textContent.trim() === ${JSON.stringify(text)} && one.getAttribute("aria-disabled") !== "true" && !one.disabled); one?.click(); return Boolean(one); })()`;
const isSeen = `document.querySelector("section[aria-label='Chosen image'] img")?.complete`;
export const opened = [
  {
    name: "Reassign an X-ray",
    address: "/images/unassigned",
    steps: [isSeen, press("Reassign..."), `document.querySelector("[data-panel] img")`],
  },
  {
    name: "Discard an X-ray",
    address: "/images/unassigned",
    steps: [isSeen, press("Discard..."), `document.querySelector("[data-panel] img")`],
  },
];

const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const day = 24 * 60;
const room2 = { Helper: 2, Computer: "ROOM-2" };
const room4 = { Helper: 4, Computer: "ROOM-4" };
const key = (number) => String(number).padStart(2, "0").repeat(16);
const plain = {
  ...room2,
  IsPatientSure: true,
  MountNum: 911,
  IsTimeSure: true,
  UserNum: 1,
  ProvNum: 21,
  ImagingDeviceNum: 1,
  Came: "Asked",
  Width: 1700,
  Height: 1300,
  Bits: 8,
  MissingRows: 0,
};
const slot = (SlotNumber) => ({ SlotNumber, MountItemNum: 10 + SlotNumber });
const none = { MountNum: null, SlotNumber: null, MountItemNum: null };

/** With where each would go. One without a plan belongs to nobody. */
export const waiting = () =>
  [
    { PatNum: 1204, ...slot(3), ...room4, DateTaken: ago(9 * day), plan: { To: "Single", Why: "MountGone" } },
    { PatNum: 105, ...none, ...room4, DateTaken: ago(2 * day + 30), Bits: 12, plan: { To: "Single", Why: null } },
    {
      PatNum: 105,
      ...slot(1),
      ...room4,
      Came: "Extra",
      DateTaken: ago(2 * day + 28),
      plan: { To: "Beside", Why: "OneMore" },
    },
    { PatNum: 912, ...slot(2), DateTaken: ago(55), MissingRows: 210, plan: { To: "Slot", Why: null } },
    { PatNum: 912, ...slot(1), DateTaken: ago(54), plan: { To: "Beside", Why: "SlotTaken" } },
    { PatNum: 911, ...slot(2), DateTaken: ago(20), Came: "Late", plan: { To: "Slot", Why: null } },
    {
      PatNum: 911,
      ...slot(3),
      DateTaken: ago(18),
      MissingRows: null,
      IsTimeSure: false,
      plan: { To: "Slot", Why: null },
    },
    { PatNum: 911, ...slot(4), DateTaken: ago(17), Came: "Again", IsPatientSure: false },
  ].map((one, at) => ({ ...plain, Image: key(at + 1), ...one }));

/** Who has many X-rays there: each of these looks like another one of theirs. */
const drawer = 920;

/** What a series under way hands over again is put there (../../taking/made-up/answers.mjs): `placed` is called when somebody gives it its place. */
export let captures = [];

export function begin() {
  const all = waiting();
  captures = all;
  let DocNum = 990_000;
  const any = ["ImageCreate", "ImageEdit", "ImageDelete"];
  const planOf = ({ plan, PatNum, MountNum, MountItemNum }) => ({
    ...plan,
    PatNum,
    MountNum: plan.To === "Single" ? null : MountNum,
    MountItemNum: plan.To === "Single" ? null : MountItemNum,
    DocCategory: plan.To === "Single" ? null : 102,
  });
  const away = (one) => all.splice(all.indexOf(one), 1);
  const isPart = ({ MissingRows }, { AsItIs }) => {
    if (MissingRows !== 0 && !AsItIs)
      throw refuse(409, "incomplete", "Rows of this image are missing", { MissingRows });
  };
  const reasonOf = ({ Reason }, MaxLength) => {
    if (!Reason?.trim() || Reason.length > MaxLength)
      throw refuse(422, "reason_missing", "Type the reason.", { MaxLength });
  };
  const ways = {
    "GET Small": (one, { url, session }) => {
      needs(session, ...any);
      const Longest = url.searchParams.get("Longest");
      const drawn = new URL(
        `http://x/app/images/${drawer * 1000 + Number(one.Image.slice(0, 2))}/Small?Longest=${Longest}`,
      );
      const made = imagesAnswer("GET", drawn, [{ PatNum: drawer }]);
      return { bytes: made.bytes, type: made.type };
    },
    "GET Plan": (one, { session }) => {
      needs(session, "ImageCreate");
      if (!one.plan) throw refuse(409, "patient_unknown", "Nobody knows whose image this is.");
      return { body: planOf(one) };
    },
    "POST Assign": (one, { session, given }) => {
      needs(session, "ImageCreate");
      if (one.placed && given.IsTheirs) {
        isPart(one, given);
        away(one);
        return { body: { DocNum: one.placed(given.To), PatNum: one.PatNum } };
      }
      if (!one.plan) throw refuse(409, "patient_unknown", "Nobody knows whose image this is.");
      const Plan = planOf(one);
      if (given.To !== Plan.To) throw refuse(409, "plan_changed", "The image goes to another place now.", { Plan });
      isPart(one, given);
      if (!(Plan.DocCategory ?? given.DocCategory)) throw refuse(422, "category_missing", "Choose a category.");
      away(one);
      DocNum += 1;
      return { body: { DocNum, PatNum: one.PatNum } };
    },
    "POST Reassign": (one, { session, given }) => {
      needs(session, "ImageEdit");
      reasonOf(given, 1000);
      isPart(one, given);
      away(one);
      DocNum += 1;
      return { body: { DocNum, PatNum: given.PatNum } };
    },
    "POST Discard": (one, { session, given }) => {
      needs(session, "ImageDelete");
      reasonOf(given, 600);
      away(one);
      return { body: undefined };
    },
  };
  return (asked) => {
    if (asked.name === "GET /app/captures") {
      needs(asked.session, ...any);
      const Captures = all.map(({ plan: _, placed: _placed, ...one }) => one);
      return { body: { Captures, Away: [{ Number: 3, Computer: "ROOM-3" }] } };
    }
    const found = /^\/app\/captures\/(\w+)\/(\w+)$/.exec(asked.path);
    const way = found && ways[`${asked.method} ${found[2]}`];
    if (!way) return undefined;
    const one = all.find(({ Image }) => Image === found[1]);
    if (!one) throw refuse(404, "no_capture", "This image isn't waiting any more.");
    return way(one, asked);
  };
}
