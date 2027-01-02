// SPDX-License-Identifier: AGPL-3.0-or-later
// A helper that isn't one, for the made-up web server (dev/world.mjs): it goes through a series by itself, as if somebody took an X-ray every few
// seconds. In slot 2 the image gets lost once on its way; asked once more, the sensor hands two over. That of slot 3 comes with rows missing, so that one
// sees what is said then. No sensor is behind it, and the pictures are drawn.
import { needs, refuse } from "../../../../../dev/world.mjs";
import { captures } from "../../captures/made-up/answers.mjs";
import { savesOf } from "../../made-up/images.mjs";

const press = (text) =>
  `(() => { const one = [...document.querySelectorAll("button")].find((one) => one.textContent.trim().startsWith(${JSON.stringify(text)}) && one.getAttribute("aria-disabled") !== "true" && !one.disabled); one?.click(); return Boolean(one); })()`;
const title = `document.querySelector("h1")?.textContent`;
/** The series of one size is still there in the next, so it is ended first where a new one is to be seen. */
const choose = (at) =>
  `(() => { const one = document.querySelector("main select"); if (!one || one.options.length < ${at + 1}) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(one, one.options[${at}].value); one.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`;
const device = (words) =>
  `(() => { const one = [...document.querySelectorAll("main label")].find((one) => one.textContent.includes(${JSON.stringify(words)}))?.querySelector("input"); one?.click(); return Boolean(one); })()`;
const started = [
  `${title} === "X-ray Capture" || (() => { const one = document.querySelector("input[value='layout 1']"); one?.click(); return Boolean(one); })()`,
  `${title} === "X-ray Capture" || ${choose(1)}`,
  `${title} === "X-ray Capture" || ${device("Sensor in Room 2")}`,
  `${title} === "X-ray Capture" || ${press("Start X-rays")}`,
  `${title} === "X-ray Capture"`,
];
export const looks = ["/patients/912/capture"];
export const opened = [
  {
    name: "X-rays under way",
    address: "/patients/911/capture",
    steps: [
      `${title} === "Mount / Acquire" || ${press("End")}`,
      `${title} === "Mount / Acquire" || ${press("Back to the start")}`,
      `${title} === "Mount / Acquire"`,
      ...started,
      `document.querySelector("[data-next=true]")`,
    ],
  },
  {
    name: "An X-ray may be held",
    address: "/patients/911/capture",
    steps: [...started, `/may still hold/.test(document.querySelector("[role=alert]")?.textContent)`],
  },
  {
    name: "An X-ray is incomplete",
    address: "/patients/911/capture",
    steps: [
      ...started,
      `/before the dentist has looked/.test(document.querySelector("main")?.textContent) || (${press("Go on without it")}, false)`,
    ],
  },
];

const sensor = (ImagingDeviceNum, Description, ComputerName, DeviceType = "TwainRadiograph") => ({
  ImagingDeviceNum,
  Description,
  ComputerName,
  DeviceType,
  TwainName: "Made-up source",
  ItemOrder: ImagingDeviceNum,
  ShowTwainUI: false,
});
export const lists = {
  ImagingDevices: [
    sensor(1, "Sensor in Room 2", "ROOM-2"),
    sensor(2, "Small sensor", ""),
    sensor(3, "Sensor in Room 4", "ROOM-4"),
    sensor(4, "Old scanner", "ROOM-2", "TwainMulti"),
  ],
};

/** Who has many X-rays there: each new image looks like one of theirs. */
const drawer = 920;
/** In milliseconds: how long each thing takes. */
const pace = { Opening: 700, Ready: 4_000, Receiving: 900, Storing: 400, filing: 1_200 };

export function begin(world) {
  const saves = savesOf(world);
  let drawn = 200;
  /** The one series. */
  let now = null;
  let count = 0;

  const say = (line) => {
    const text = `event: helper\ndata: ${JSON.stringify(line)}\n\n`;
    for (const stream of now.streams) stream.write(text);
  };
  const plain = () => ({
    Is: "State",
    Take: now.take,
    Slot: now.slot,
    Next: now.next,
    IsTestDue: false,
    Extras: !isSingle(),
  });
  const state = (more) => {
    now.state = { ...plain(), ...more };
    say(now.state);
  };
  const after = (time, run) => {
    clearTimeout(now.timer);
    const own = now;
    now.timer = setTimeout(() => own === now && run(), time);
  };
  const image = (one, more) => {
    Object.assign(one, more);
    say(one);
  };
  const isSingle = () => now.of.MountNum === null;
  const over = () => {
    clearTimeout(now.timer);
    now.of.IsOver = true;
    now.state = { Is: "Over" };
    say(now.state);
  };
  const take = () => {
    now.take += 1;
    now.slot = now.next.shift() ?? null;
    state({ State: "Opening" });
    after(pace.Opening, () => {
      state({ State: "Ready", SaysSo: now.slot?.Number === 3 || now.extras > 0 });
      // After two extras nobody exposes any more.
      if (now.slot || isSingle() || now.extras < 2) after(pace.Ready, receive);
    });
  };
  /** Two come, and nobody knows whose they are. */
  const handOver = () => {
    const own = now;
    const both = [1, 2].map((number) => {
      const one = {
        Is: "Image",
        Image: String(now.take * 10 + number).padEnd(32, "0"),
        Slot: now.slot,
        State: "Waits",
        MissingRows: 0,
      };
      const placed = (To) => {
        const DocNum = file(own.of, To === "Slot" ? one.Slot : null, "");
        image(one, { State: "Filed", DocNum, LacksWord: false });
        return DocNum;
      };
      own.images.push(one);
      say(one);
      const { PatNum, MountNum, ImagingDeviceNum, ProvNum } = own.of;
      return {
        ...{ Image: one.Image, Helper: 7, Computer: "ROOM-2", PatNum, IsPatientSure: false, MountNum, ProvNum },
        ...{ MountItemNum: now.slot?.MountItemNum ?? null, SlotNumber: now.slot?.Number ?? null, ImagingDeviceNum },
        ...{ DateTaken: new Date().toISOString(), IsTimeSure: true, UserNum: 1, Came: "Again" },
        ...{ Width: 1700, Height: 1300, Bits: 8, MissingRows: 0, placed },
      };
    });
    captures.push(...both);
    state({
      State: "Failed",
      Why: "HandedOver",
      Code: null,
      MayBeExposed: true,
      MayHold: false,
      CanAskAgain: true,
    });
  };
  const receive = () => {
    state({ State: "Receiving" });
    after(pace.Receiving, () => {
      if (now.slot?.Number === 2 && !now.hasFailed) {
        now.hasFailed = true;
        return state({
          State: "Failed",
          Why: "Broken",
          Code: null,
          MayBeExposed: true,
          MayHold: true,
          CanAskAgain: true,
        });
      }
      state({ State: "Storing" });
      after(pace.Storing, () => {
        count += 1;
        const one = {
          Is: "Image",
          Image: String(count).padStart(32, "0"),
          Slot: now.slot,
          State: "Arrived",
          MissingRows: now.slot?.Number === 3 ? 210 : 0,
          ...(isSingle() && { ToothNumbers: now.teeth }),
          ...(!isSingle() && !now.slot && { Extra: ++now.extras }),
        };
        now.images.push(one);
        say(one);
        const { of, slot: at, teeth } = now;
        setTimeout(
          () => now && image(one, { State: "Filed", DocNum: file(of, at, teeth, one.Extra), LacksWord: false }),
          pace.filing,
        ).unref?.();
        take();
      });
    });
  };
  /** Any X-ray of somebody else becomes the new one. */
  const file = ({ PatNum, MountNum }, at, ToothNumbers, Extra) => {
    const session = { user: { has: ["ImageCreate", "ImageEdit", "ImageDelete"] } };
    drawn += 1;
    const DocNum = drawer * 1000 + drawn;
    const seen = (version) => ({ DocNum, ETag: `"${DocNum}-${version}"` });
    saves["POST /documents/MoveToPatient"]({
      session,
      given: { PatNum, Documents: [seen(0)], Mount: null },
    });
    if (MountNum)
      saves["POST /mounts/{}/Drop"]({
        nums: [MountNum],
        session,
        given: { Document: seen(1), MountItemNum: at?.MountItemNum ?? null, InSlot: null },
      });
    const fields = Extra ? { Description: `Extra ${Extra}` } : ToothNumbers ? { ToothNumbers } : null;
    if (fields)
      saves["PUT /documents/{}"]({
        nums: [DocNum],
        session,
        given: { ...fields, Reason: "ItemInfo" },
        request: { headers: { "if-match": seen(MountNum ? 2 : 1).ETag } },
        answer: { setHeader() {} },
      });
    return DocNum;
  };

  const slotsOf = (MountNum, Next) => {
    const isMade = MountNum >= 5000;
    return Array.from({ length: isMade ? 4 : 18 }, (_, at) => ({
      MountItemNum: (isMade ? MountNum * 100 : 0) + at + 1,
      Number: at + 1,
      Bits: 8,
    })).filter((one) => !Next || Next.includes(one.MountItemNum));
  };
  const named = (Next) => Next.map((one) => now.of.Slots.find(({ MountItemNum }) => MountItemNum === one));

  return ({ name, path, session, given, answer, request }) => {
    if (name === "GET /app/helper")
      return {
        body: {
          Helper: session.user.UserName === "Dr. Example" ? null : { Number: 7, Computer: "ROOM-2" },
          Series: now?.key ?? null,
          Of: now?.of ?? null,
        },
      };
    if (name === "POST /app/helper/series") {
      needs(session, "ImageCreate");
      if (now && !now.of.IsOver) throw refuse(409, "helper_busy", "X-rays are being taken already");
      const { PatNum, MountNum = null, Next = [], ImagingDeviceNum, ProvNum = null, DocCategory = null } = given;
      const Slots = MountNum === null ? [] : slotsOf(MountNum);
      const of = { PatNum, MountNum, ImagingDeviceNum, DocCategory, ProvNum, Slots, Why8Bits: null, IsOver: false };
      now = {
        key: `series-${Date.now()}`,
        of,
        streams: new Set(),
        images: [],
        take: 0,
        slot: null,
        next: [],
        teeth: "",
        extras: 0,
      };
      now.next = named(Next);
      take();
      return { body: { Series: now.key, Slots, Why8Bits: null } };
    }
    const [, key, what] = /^\/app\/helper\/series\/([\w-]+)\/(\w+)$/.exec(path) ?? [];
    if (!key) return undefined;
    if (key !== now?.key) throw refuse(404, "no_series", "There is no such series");
    if (what === "events") {
      answer.writeHead(200, { "Content-Type": "text/event-stream" });
      const own = now;
      own.streams.add(answer);
      const alive = setInterval(() => answer.write('event: helper\ndata: {"Is":"Alive"}\n\n'), 5_000);
      request.on("close", () => {
        clearInterval(alive);
        own.streams.delete(answer);
      });
      const teeth = { Is: "Teeth", ToothNumbers: now.teeth };
      for (const line of [{ Is: "Helper", IsConnected: true }, teeth, ...now.images, now.state])
        answer.write(`event: helper\ndata: ${JSON.stringify(line)}\n\n`);
      // It stays open: nothing is to be written as an answer any more.
      return new Promise(() => {});
    }
    if (what === "stop") over();
    else if (what === "teeth") {
      now.teeth = given.ToothNumbers;
      say({ Is: "Teeth", ToothNumbers: now.teeth });
    } else if (what === "target" && given.Take === now.take) {
      now.next = named(given.Next);
      now.isLeft = now.state.State === "Failed";
      if (given.AtOnce) take();
      else
        state(
          now.state.State === "Ready" ? { State: "Ready", SaysSo: now.state.SaysSo } : { ...now.state, Next: now.next },
        );
    } else if (what === "again") {
      // A slot that somebody has filled meanwhile isn't due again.
      if (given.How === "GoOn" && !now.isLeft) now.next.unshift(now.slot);
      now.isLeft = false;
      if (given.How === "GoOn") take();
      else handOver();
    } else if (what === "target") say(now.state);
    return { body: undefined };
  };
}
