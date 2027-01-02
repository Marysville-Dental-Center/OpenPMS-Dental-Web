// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame: before the start, and a series whose helper says what the test lets it say.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Capture } from "../../../api/captures";
import { setSession } from "../../../api/client";
import type { ImageLine, SeriesLine } from "../../../api/helper";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { waiting } from "../captures/made-up/answers.mjs";
import { lists as madeUpLayouts } from "../made-up/images.mjs";
import { lists as madeUp } from "./made-up/answers.mjs";
import { failed, image, ready, slot, state } from "./testing";

giveSizes();

const people = [
  { PatNum: 911, LName: "Demo", FName: "Jay", Birthdate: "1977-08-22", Age: 49, PatStatus: "Patient", MayOpen: true },
  { PatNum: 912, LName: "Demo", FName: "Ines", Birthdate: "1979-03-14", Age: 47, PatStatus: "Patient", MayOpen: true },
];
const lists: Record<string, unknown[]> = {
  ...madeUp,
  MountItemDefs: madeUpLayouts.MountItemDefs,
  MountItemDefGuides: madeUpLayouts.MountItemDefGuides,
  Defs: [
    { DefNum: 102, Category: "ImageCats", ItemOrder: 0, ItemName: "X-rays", ItemValue: "X", IsHidden: false },
    { DefNum: 103, Category: "ImageCats", ItemOrder: 1, ItemName: "Photos", ItemValue: "", IsHidden: false },
  ],
  Providers: [{ ProvNum: 21, Abbr: "EXAM", FName: "Uma", LName: "Example", IsHidden: false }],
  MountDefs: [
    { MountDefNum: 1, Description: "Bitewings, 4", ItemOrder: 0, Width: 1260, Height: 250, DefaultCat: 102 },
    { MountDefNum: 2, Description: "Photos, 2", ItemOrder: 1, Width: 640, Height: 300, DefaultCat: 103 },
  ],
};
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2099-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "ROOM-2", IsShared: false, HasHelper: true },
  Version: "0",
};

/** The streams that are open. */
class Source {
  static all: Source[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  #hear: (event: { data: string }) => void = () => {};
  isClosed = false;
  constructor(readonly address: string) {
    Source.all.push(this);
  }
  addEventListener(name: string, hear: (event: { data: string }) => void) {
    if (name === "helper") this.#hear = hear;
  }
  close() {
    this.isClosed = true;
  }
  say(...lines: object[]) {
    act(() => {
      for (const line of lines) this.#hear({ data: JSON.stringify(line) });
    });
  }
}
const streams = () => Source.all.filter(({ address, isClosed }) => address.includes("/app/helper/") && !isClosed);
const stream = async () => {
  await waitFor(() => expect(streams()).toHaveLength(1));
  return streams()[0] as Source;
};

let granted: string[];
let beside: { Helper: object | null; Series: string | null; Of: object | null };
/** DocNum by slot. */
let filled: Map<number, number>;
let out: number[];
let day: string;
let instead: [name: string, give: () => Response | Promise<Response>][];
/** Other mounts than the one in the list. */
let views: Record<string, () => unknown> = {};
let asked: { name: string; body: Record<string, unknown> | undefined }[];
const sent = (part: string) => asked.filter(({ name }) => name.startsWith("POST") && name.includes(part));

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const no = (status: number, code: string) => () =>
  json(status, { type: "about:blank", title: "Made up", status, code });
const lost = () => Promise.reject(new TypeError("Failed to fetch"));

const documentOf = (DocNum: number, MountItemNum: number) => ({
  Document: { DocNum, PatNum: 912, MountItemNum, DocCategory: 102, DateCreated: `${day}T09:00:00-08:00` },
  ETag: `"${DocNum}-${MountItemNum}"`,
  Adjustments: null,
});
const view = () => ({
  Mount: {
    MountNum: 7,
    PatNum: 912,
    Description: "Bitewings, 9",
    DateCreated: `${day}T09:00:00-08:00`,
    Width: 1000,
    Height: 100,
    ColorBack: -16777216,
  },
  ETag: '"m"',
  Items: [
    ...Array.from({ length: 9 }, (_, at) => ({
      MountItemNum: 701 + at,
      ItemOrder: at + 1,
      Xpos: at * 100,
      Ypos: 0,
      Width: 90,
      Height: 90,
      ToothNumbers: at === 6 ? "14,15" : "",
    })),
    ...out.map((DocNum) => ({ MountItemNum: DocNum + 1000, ItemOrder: -1, Xpos: 0, Ypos: 0, Width: 90, Height: 90 })),
  ],
  Guides: [],
  Documents: [
    ...[...filled].map(([at, DocNum]) => documentOf(DocNum, at)),
    ...out.map((DocNum) => documentOf(DocNum, DocNum + 1000)),
  ],
  Drawings: [],
  Covers: { PatNums: [912] },
});
const of = {
  PatNum: 912,
  MountNum: 7,
  ImagingDeviceNum: 1,
  DocCategory: null,
  ProvNum: 21,
  Why8Bits: null,
  IsOver: false,
};
const Slots = Array.from({ length: 9 }, (_, at) => slot(at + 1));

async function serve(address: string, { method = "GET", body }: RequestInit = {}): Promise<Response> {
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  const name = `${method} ${path}`;
  const given = typeof body === "string" ? JSON.parse(body) : undefined;
  asked.push({ name, body: given });
  const at = instead.findIndex(([one]) => name === one);
  if (at >= 0) return (instead.splice(at, 1)[0]?.[1] ?? lost)();
  if (path === "/app/session") return json(200, session);
  if (path.endsWith("/Small"))
    return new Response(new Blob(["x"], { type: "image/png" }), {
      headers: { "Openpms-Image-Width": "900", "Openpms-Image-Height": "700" },
    });
  if (path === "/auth/me") return json(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return json(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/patients/Search") {
    const Items = people.filter((one) => given.PatNums?.includes(one.PatNum));
    return json(200, { Items, HasMore: false, ServerDateTime: new Date().toISOString() });
  }
  if (path === "/referencedata") {
    const Items = (url.searchParams.get("Lists") ?? "")
      .split(",")
      .map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] }));
    return json(200, { Items, ServerDateTime: new Date().toISOString() });
  }
  if (path.startsWith("/imagesmodules/")) {
    const PatNum = Number(path.split("/")[2]);
    const Images = [
      { MountNum: 7, DocCategory: 102, Description: "Bitewings, 9", DateCreated: `${day}T09:00:00-08:00` },
    ];
    return json(200, {
      PatNum,
      Family: { Members: [{ PatNum, PatStatus: "Patient" }] },
      Images: PatNum === 912 ? Images : [],
      Capture: { ProvNumRadiograph: 21 },
    });
  }
  if (path === "/mounts/7/View") return json(200, (views[path] ?? view)());
  if (name.startsWith("PUT /documents/")) return json(200, { DocNum: Number(path.split("/")[2]), ...given });
  const other = views[path];
  if (other) return json(200, other());
  if (name === "POST /mounts/FromDef") return json(200, { MountNum: 7, PatNum: given.PatNum });
  if (name === "POST /mounts/7/Discard") return json(204);
  if (name === "POST /mounts/7/Retake") {
    filled = new Map([...filled].filter(([, one]) => one !== given.Document.DocNum));
    out.push(given.Document.DocNum);
    return json(200, { MountNum: 7, Documents: [{ DocNum: given.Document.DocNum }] });
  }
  if (name === "POST /mounts/7/Place") {
    const { Gesture, Document, MountItemNum } = given;
    if (Gesture === "Unmount") {
      filled = new Map([...filled].filter(([, one]) => one !== Document.DocNum));
      out.push(Document.DocNum);
    } else {
      out = out.filter((one) => one !== Document.DocNum);
      filled.set(MountItemNum, Document.DocNum);
    }
    return json(200, { MountNum: 7, Documents: [{ DocNum: Document.DocNum }] });
  }
  if (name === "GET /app/helper") return json(200, beside);
  if (name === "POST /app/helper/series") {
    beside = { ...beside, Series: "one", Of: { ...of, MountNum: given.MountNum ?? null, Slots } };
    return json(201, { Series: "one", Slots: given.MountNum ? Slots : [], Why8Bits: null });
  }
  if (name.startsWith("POST /app/helper/series/")) return json(204);
  return no(404, "not_found")();
}

beforeEach(() => {
  granted = ["ImageCreate", "ImageEdit", "ImagingModule"];
  beside = { Helper: { Number: 7, Computer: "room-2" }, Series: null, Of: null };
  filled = new Map();
  out = [];
  views = {};
  day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  instead = [];
  asked = [];
  Source.all = [];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Source);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const open = (patNum = 912, search = "") => {
  history.replaceState(null, "", `/patients/${patNum}/capture${search}`);
  render(<Frame />);
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const isOff = (element: HTMLElement) =>
  element.getAttribute("aria-disabled") === "true" || element.hasAttribute("disabled");
const isOn = (name: string | RegExp) => waitFor(() => expect(isOff(button(name))).toBe(false), { timeout: 3_000 });
const press = async (name: string | RegExp) => {
  await isOn(name);
  fireEvent.click(button(name));
};
const startPage = () => screen.findByRole("heading", { name: "Mount / Acquire" });
const choose = async (name: RegExp) => fireEvent.click(await screen.findByRole("radio", { name }));
const START = "Start X-rays for Ines Demo";

/** A series of this patient is under way, and the page is opened. */
const running = async (...lines: SeriesLine[]) => {
  beside = { ...beside, Series: "one", Of: { ...of, Slots } };
  open();
  const now = await stream();
  act(() => now.onopen?.());
  now.say({ Is: "Helper", IsConnected: true }, ...lines);
  await screen.findByRole("group", { name: "Bitewings, 9" });
  return now;
};
const place = (number: number) => screen.getByRole("button", { name: new RegExp(`^Slot ${number}\\b`) });
const alarm = () => within(screen.getByRole("region", { name: "What the sensor does" })).getByRole("alert");

// ---- Before the start ----

test("the sensors of this computer, the layouts for X-rays, and the name on the button; nothing is begun by itself", async () => {
  open();
  await startPage();
  await screen.findByRole("radio", { name: /Bitewings, 4/ });
  expect(screen.queryByRole("radio", { name: /Photos, 2/ })).toBeNull();
  screen.getByRole("radio", { name: "Sensor in Room 2" });
  screen.getByRole("radio", { name: "Small sensor" });
  expect(screen.queryByRole("radio", { name: "Sensor in Room 4" })).toBeNull();
  expect(screen.queryByRole("radio", { name: "Old scanner" })).toBeNull();
  expect(isOff(await screen.findByRole("button", { name: START }))).toBe(true);
  await expectNoAxeFaults();
  expect(sent("/app/helper")).toHaveLength(0);
  expect(document.title).not.toContain("Demo");
});

test("a new mount is made, then the series begins with its empty slots; Enter doesn't do it", async () => {
  open();
  await choose(/Bitewings, 4/);
  await choose(/Sensor in Room 2/);
  await isOn(START);
  const start = button(START);
  expect(fireEvent.keyDown(start, { key: "Enter" })).toBe(false);
  expect(fireEvent.keyDown(start, { key: " " })).toBe(true);
  expect(sent("/mounts/FromDef")).toHaveLength(0);
  fireEvent.click(start);
  fireEvent.click(start);
  await stream();
  expect(sent("/mounts/FromDef")).toHaveLength(1);
  expect(sent("/mounts/FromDef")[0]?.body).toMatchObject({ PatNum: 912, MountDefNum: 1, DocCategory: 102 });
  expect(sent("/app/helper/series")).toEqual([
    {
      name: "POST /app/helper/series",
      body: { PatNum: 912, ImagingDeviceNum: 1, ProvNum: 21, MountNum: 7, Next: Slots.map((one) => one.MountItemNum) },
    },
  ]);
  await screen.findByRole("heading", { name: "X-ray Capture" });
});

test("a refusal says what to do, and the mount that was made for it goes again", async () => {
  instead = [["POST /app/helper/series", no(422, "not_tested")]];
  open();
  await choose(/Bitewings, 4/);
  await choose(/Sensor in Room 2/);
  await press(START);
  await screen.findByText(/hasn't been tested with the helper yet. The sensor is tested in the helper's window/);
  expect(sent("/Discard")[0]?.body).toMatchObject({
    Reason: "SessionRefused",
    Text: expect.stringContaining("hasn't been tested"),
  });
  await press(START);
  await stream();
  const [first, second] = sent("/mounts/FromDef").map(({ body }) => body?.MountKey);
  expect(second).not.toBe(first);
  expect(sent("/Discard")).toHaveLength(1);
});

test("what the API says of a refusal doesn't go into the security log, as a name may stand in it", async () => {
  const problem = {
    title: "Mary Sample can't be used",
    detail: "Mary Sample, born 1980",
    status: 409,
    code: "never_heard_of",
  };
  instead = [["POST /app/helper/series", () => json(409, problem)]];
  open();
  await choose(/Bitewings, 4/);
  await choose(/Sensor in Room 2/);
  await press(START);
  await waitFor(() => expect(sent("/Discard")).toHaveLength(1));
  expect(sent("/Discard")[0]?.body).toEqual({
    Reason: "SessionRefused",
    Text: "The series was refused (never_heard_of).",
  });
});

test("a refusal, and the mount can't be taken back: a second press makes no second one", async () => {
  instead = [
    ["POST /app/helper/series", no(422, "not_tested")],
    ["POST /mounts/7/Discard", no(409, "mount_has_images")],
  ];
  open();
  await choose(/Bitewings, 4/);
  await choose(/Sensor in Room 2/);
  await press(START);
  await screen.findByText(/hasn't been tested with the helper yet. The sensor is tested in the helper's window/);
  await press(START);
  await stream();
  const [first, second] = sent("/mounts/FromDef").map(({ body }) => body?.MountKey);
  expect(first).toBeTruthy();
  expect(second).toBe(first);
});

test("the answer to the start is lost: what the web server says now counts, and nothing is sent again", async () => {
  instead = [
    [
      "POST /app/helper/series",
      () => {
        beside = { ...beside, Series: "one", Of: { ...of, Slots } };
        return lost();
      },
    ],
  ];
  open();
  await choose(/Bitewings, 9/);
  await choose(/Sensor in Room 2/);
  await press(START);
  expect((await stream()).address).toContain("/series/one/events");
  expect(sent("/app/helper/series")).toHaveLength(1);
});

test("a mount that wasn't made today is asked about, and only its empty slots are taken", async () => {
  day = "2026-03-02";
  filled = new Map([[701, 5001]]);
  open();
  await choose(/Bitewings, 9.*1 of 9.*Not made today/);
  await choose(/Sensor in Room 2/);
  await press(START);
  await screen.findByRole("dialog", { name: "This mount wasn't made today" });
  expect(sent("/app/helper")).toHaveLength(0);
  fireEvent.click(button("Use this mount"));
  await stream();
  expect(sent("/app/helper/series")[0]?.body?.Next).toEqual(Slots.slice(1).map((one) => one.MountItemNum));
});

// ---- The mount that was open in Imaging ----

const chosenOnes = () =>
  screen.queryAllByRole("radio", { checked: true }).filter((one) => !/ensor/.test(nameOfRadio(one)));
const nameOfRadio = (one: HTMLElement) => one.closest("label")?.textContent ?? "";
/** A mount that isn't among the newest. */
const old = (more: object = {}, rest: object = {}) => ({
  "/mounts/6/View": () => {
    const now = view();
    return {
      ...now,
      Mount: { ...now.Mount, MountNum: 6, Description: "Old, 9", DateCreated: "2026-03-02T09:00:00-08:00", ...more },
      ...rest,
    };
  },
});

test("the mount of the address is chosen and stands first, also an old one, and is asked about as before", async () => {
  filled = new Map([[701, 5001]]);
  views = old();
  open(912, "?mount=6");
  const first = await screen.findByRole("radio", { name: /Old, 9.*1 of 9.*Not made today/ });
  const newest = await screen.findByRole("radio", { name: /Bitewings, 9.*1 of 9/ });
  expect(first.compareDocumentPosition(newest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(chosenOnes()).toEqual([first]);
  await expectNoAxeFaults();
  await choose(/Sensor in Room 2/);
  await press(START);
  await screen.findByRole("dialog", { name: "This mount wasn't made today" });
  expect(sent("/app/helper")).toHaveLength(0);
  fireEvent.click(button("Use this mount"));
  await stream();
  expect(sent("/app/helper/series")[0]?.body).toMatchObject({
    MountNum: 6,
    Next: Slots.slice(1).map((one) => one.MountItemNum),
  });
});

test("a slot is taken again from Imaging: Start moves its image first and takes only that one", async () => {
  filled = new Map(Slots.map(({ MountItemNum }) => [MountItemNum, MountItemNum + 4300]));
  open(912, "?mount=7&slot=703");
  const row = await screen.findByRole("radio", { name: /Bitewings, 9.*9 of 9.*Retake: slot 3/ });
  expect(chosenOnes()).toEqual([row]);
  await screen.findByText(/^Retake of slot 3: Start puts its image beside the mount and takes only this slot again\./);
  await choose(/Sensor in Room 2/);
  await expectNoAxeFaults();
  // It can't be moved: then nothing is begun.
  instead = [["POST /mounts/7/Retake", no(412, "precondition_failed")]];
  await press(START);
  await screen.findByText(/^The image of slot 3 wasn't moved, and no series has begun\./);
  expect(sent("/app/helper/series")).toHaveLength(0);
  // Moved, and then the helper refuses: the next Start moves nothing more.
  instead = [["POST /app/helper/series", no(409, "helper_busy")]];
  await press(START);
  await screen.findByText(/^Retake of slot 3: its image lies beside the mount\. Start takes only this slot\./);
  await press(START);
  await stream();
  expect(sent("/Retake")).toHaveLength(2);
  expect(sent("/app/helper/series").at(-1)?.body).toMatchObject({ MountNum: 7, Next: [703] });
});

test("another mount is chosen in place of the retake: its empty slots are taken, and no image is moved", async () => {
  filled = new Map(Slots.map(({ MountItemNum }) => [MountItemNum, MountItemNum + 4300]));
  open(912, "?mount=7&slot=703");
  await screen.findByText(/^Retake of slot 3/);
  await choose(/Bitewings, 4/);
  expect(screen.queryByText(/^Retake of slot 3/)).toBeNull();
});

test("somebody chooses another one than that of the address: it stays so, and each stands there once", async () => {
  open(912, "?mount=7");
  const only = await screen.findByRole("radio", { name: /Bitewings, 9.*0 of 9/ });
  expect(chosenOnes()).toEqual([only]);
  await choose(/Bitewings, 4/);
  expect(chosenOnes().map(nameOfRadio).join()).toContain("Bitewings, 4");
  expect(screen.getAllByRole("radio", { name: /Bitewings, 9.*0 of 9/ })).toHaveLength(1);
});

test.each<[string, () => typeof views, RegExp]>([
  [
    "another patient's",
    () => old({ PatNum: 105, Description: "Secret" }),
    /^The mount that was asked for is another patient's\. Choose one here\.$/,
  ],
  ["gone", () => ({}), /^The mount that was open isn't there any more\./],
  [
    "for photos",
    () => old({}, { Guides: [{ MountItemNum: 701, SlotKind: "Intraoral" }] }),
    /^Old, 9 is for photos, and not for X-rays\./,
  ],
  [
    "full",
    () => old({}, { Documents: Slots.map(({ MountItemNum }) => documentOf(MountItemNum + 4000, MountItemNum)) }),
    /^Old, 9 has no empty slot for an X-ray\./,
  ],
])("the mount of the address is %s: nothing is chosen, and no other in its place", async (_, given, words) => {
  views = given();
  open(912, "?mount=6");
  await screen.findByText(words);
  await screen.findByRole("radio", { name: /Bitewings, 9.*0 of 9/ });
  expect(chosenOnes()).toEqual([]);
  expect(screen.queryByText(/Secret/)).toBeNull();
  await choose(/Sensor in Room 2/);
  expect(isOff(button(START))).toBe(true);
  await expectNoAxeFaults();
});

test("while a series runs the address changes nothing", async () => {
  views = old();
  beside = { ...beside, Series: "one", Of: { ...of, Slots } };
  open(912, "?mount=6");
  const now = await stream();
  act(() => now.onopen?.());
  now.say({ Is: "Helper", IsConnected: true }, ready());
  await screen.findByRole("group", { name: "Bitewings, 9" });
  expect(asked.some(({ name }) => name.includes("/mounts/6/"))).toBe(false);
});

test("single images go into the category for X-rays", async () => {
  open();
  await choose(/Single images/);
  await choose(/Small sensor/);
  await press(START);
  await stream();
  expect(sent("/app/helper/series")[0]?.body).toEqual({
    PatNum: 912,
    ImagingDeviceNum: 2,
    ProvNum: 21,
    DocCategory: 102,
  });
});

const singles = async (...lines: SeriesLine[]) => {
  views = Object.fromEntries(
    [5001, 5002].map((DocNum) => [
      `/documents/${DocNum}/View`,
      () => ({ Document: { ...documentOf(DocNum, 0).Document, MountItemNum: null }, ETag: `"${DocNum}"` }),
    ]),
  );
  beside = { ...beside, Series: "one", Of: { ...of, MountNum: null, DocCategory: 102, Slots: [] } };
  open();
  const now = await stream();
  act(() => now.onopen?.());
  now.say({ Is: "Helper", IsConnected: true }, ...lines, none(ready()));
  await screen.findByRole("heading", { name: "Teeth of the next image" });
  return now;
};
const none = (line: object) => ({ ...line, Slot: null, ...("Next" in line && { Next: [] }) }) as SeriesLine;
const single = (number: number, State: ImageLine["State"], ToothNumbers: string) =>
  ({ ...image(number, State), Slot: null, ToothNumbers }) as SeriesLine;
const typing = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Tooth Numbers" });
const type = (text: string) => fireEvent.change(typing(), { target: { value: text } });
const teethSent = () => sent("/teeth").map(({ body }) => body?.ToothNumbers);

test("the teeth of the next single image are told to the web server, which says what each image has got", async () => {
  // The right to make images is enough for that.
  granted = ["ImageCreate", "ImagingModule"];
  const now = await singles();
  const tooth = screen.getByRole("button", { name: "Tooth 14" });
  fireEvent.click(tooth);
  await waitFor(() => expect(teethSent()).toEqual(["14"]));
  // It is shown as what the next image gets only when the web server has said so.
  expect(screen.queryByText("Tooth: 14")).toBeNull();
  now.say({ Is: "Teeth", ToothNumbers: "14" });
  screen.getByText("Tooth: 14");
  type("14-15");
  await waitFor(() => expect(teethSent()).toEqual(["14", "14,15"]));
  now.say({ Is: "Teeth", ToothNumbers: "14,15" });
  screen.getByText("Teeth: 14, 15");
  await expectNoAxeFaults();
  // While one is on its way nothing changes any more.
  now.say(none(state("Receiving")));
  expect(isOff(tooth)).toBe(true);
  now.say(single(1, "Arrived", "14,15"), none(ready()));
  expect(isOff(tooth)).toBe(false);
  // What is no tooth gives none.
  type("99");
  await waitFor(() => expect(teethSent()).toEqual(["14", "14,15", ""]));
  now.say({ Is: "Teeth", ToothNumbers: "" }, single(1, "Filed", "14,15"), single(2, "Arrived", ""));
  expect(typing().value).toBe("99");
  await waitFor(() => expect(screen.getAllByText("Teeth: 14, 15")).toHaveLength(1));
  // The page has nothing to store, so leaving asks only for the series.
  expect(asked.some(({ name }) => name.startsWith("PUT /documents/"))).toBe(false);
  now.say(single(3, "Waits", "3"));
  screen.getByText(
    /^Image 3 waits for a person\. It is filed with its teeth if that is done before you sign out\. Tooth: 3\./,
  );
});

test("a page that is opened anew knows the teeth; what the web server didn't get is said, and goes once more", async () => {
  const now = await singles({ Is: "Teeth", ToothNumbers: "14" });
  expect(typing().value).toBe("14");
  instead = [["POST /app/helper/series/one/teeth", lost]];
  type("3");
  await screen.findByText("The next image still gets the teeth from before. Tooth: 14.");
  await expectNoAxeFaults();
  fireEvent.click(button("Try again"));
  await waitFor(() => expect(teethSent()).toEqual(["3", "3"]));
  await waitFor(() => expect(screen.queryByText(/^The next image still gets/)).toBeNull());
  now.say({ Is: "Teeth", ToothNumbers: "3" });
  // Only the answer was lost: what the web server says counts.
  instead = [["POST /app/helper/series/one/teeth", lost]];
  type("5");
  await screen.findByText("The next image still gets the teeth from before. Tooth: 3.");
  now.say({ Is: "Teeth", ToothNumbers: "5" });
  await waitFor(() => expect(screen.queryByText(/^The next image still gets/)).toBeNull());
  // Chosen in another window of the same person.
  now.say({ Is: "Teeth", ToothNumbers: "A" });
  await waitFor(() => expect(typing().value).toBe("A"));
  expect(teethSent()).toEqual(["3", "3", "5"]);
});

test("no helper is paired: how one does it; a mount alone can be made", async () => {
  beside = { Helper: null, Series: null, Of: null };
  open();
  await choose(/Bitewings, 4/);
  screen.getByText("No helper is paired with this browser.");
  expect(screen.getByRole("link", { name: "This computer" }).getAttribute("href")).toBe("/setup/this-computer");
  expect(isOff(button(START))).toBe(true);
  await expectNoAxeFaults();
  await press("Create Mount only");
  await waitFor(() => expect(location.pathname + location.search).toBe("/patients/912/images?mount=7"));
  expect(sent("/app/helper")).toHaveLength(0);
});

test("a web server without the helper: no fault, but words", async () => {
  instead = [["GET /app/helper", no(404, "operation_not_allowed")]];
  open();
  await screen.findByText("No sensor computers are set up here.");
});

test("without the permission nothing is read", async () => {
  granted = ["ImagingModule"];
  open();
  await screen.findByText(/Not shown to you/);
  expect(asked.some(({ name }) => name.includes("/app/helper") || name.includes("imagesmodules"))).toBe(false);
});

test("a series of another patient: no image, no slot, no stream; only the way there, and End", async () => {
  beside = { ...beside, Series: "one", Of: { ...of, Slots } };
  open(911);
  await screen.findByRole("heading", { name: "A series of another patient isn't ended yet on this computer" });
  expect(screen.getByRole("link", { name: "Go to that patient's series" }).getAttribute("href")).toBe(
    "/patients/912/capture",
  );
  expect(streams()).toHaveLength(0);
  expect(screen.queryByText(/Ines|Bitewings/)).toBeNull();
  await expectNoAxeFaults();
  await press("End that series");
  await waitFor(() => expect(sent("/one/stop")).toHaveLength(1));
  expect(asked.some(({ name }) => name.includes("/mounts/"))).toBe(false);
});

// ---- While it runs ----

test("a reload goes on with the series; ready isn't said before the sensor says so", async () => {
  filled = new Map([[701, 5001]]);
  const now = await running(image(1, "Filed"), ready());
  await screen.findByText("The sensor's software is open, waiting for the exposure. Slot 7 of 9");
  expect(place(7).getAttribute("aria-label")).toBe("Slot 7, empty, Next image, Teeth: 14, 15");
  expect(place(1).getAttribute("aria-label")).toBe("Slot 1, taken");
  screen.getByText("1 of 9 taken");
  await expectNoAxeFaults();
  now.say(ready(true));
  screen.getByText("The sensor is ready. Slot 7 of 9");
});

test("do not expose: it is read once and not at each event, and nothing else can be pressed", async () => {
  const held = failed("Broken", { MayBeExposed: true, MayHold: true, CanAskAgain: true });
  const now = await running(ready());
  const region = alarm();
  expect(region.textContent).toBe("");
  now.say(held);
  expect(alarm()).toBe(region);
  expect(region.textContent).toBe("Do not expose. The sensor's software may still hold an image for slot 7.");
  const words = region.firstElementChild;
  now.say(held, image(1, "Arrived"), held);
  expect(region.firstElementChild).toBe(words);
  expect(place(7).getAttribute("aria-label")).toContain("May be waiting");
  expect(isOff(button("Skip"))).toBe(true);
  await expectNoAxeFaults();
  fireEvent.click(place(8));
  await screen.findByText("First decide what is to be done now, at the right.");
  expect(sent("/target")).toHaveLength(0);
  await press("Ask for the image again");
  await waitFor(() => expect(sent("/again")).toHaveLength(1));
  expect(sent("/again")[0]?.body).toEqual({ How: "SameImage" });
});

test("the image was brought into the slot by a person: going on doesn't expose for it again", async () => {
  filled = new Map([[707, 5007]]);
  await running(failed("Crashed", { MayBeExposed: true, MayHold: true }));
  await press("Go on");
  await waitFor(() => expect(sent("/again")).toHaveLength(1));
  expect(sent("/one/").map(({ name, body }) => [name.split("/").at(-1), body])).toEqual([
    ["target", { Take: 7, Next: [708, 709], AtOnce: false }],
    ["again", { How: "GoOn" }],
  ]);
});

test("a click on an empty slot takes it next, and the helper's word says whether it does", async () => {
  const now = await running(ready());
  fireEvent.click(place(9));
  await waitFor(() => expect(sent("/target")[0]?.body).toEqual({ Take: 7, Next: [709, 708], AtOnce: false }));
  screen.getByText("Then: 8, 9");
  now.say(ready(false, { Next: [slot(9), slot(8)] }));
  screen.getByText("Then: 9, 8");
});

test("the helper was further already: it says that nothing was changed", async () => {
  const now = await running(ready());
  await press("Skip");
  await waitFor(() => expect(sent("/target")[0]?.body).toEqual({ Take: 7, Next: [708, 709], AtOnce: true }));
  await waitFor(() => expect(isOff(button("Skip"))).toBe(true));
  now.say(ready(false, { Take: 9, Slot: slot(9), Next: [] }));
  await screen.findByText(/The helper was further already/);
});

test("End twice in one moment is one End, and its lost answer isn't sent again", async () => {
  instead = [["POST /app/helper/series/one/stop", lost]];
  await running(ready());
  fireEvent.click(button("End"));
  fireEvent.click(button("End"));
  await screen.findByText(/nobody knows whether the helper was told/);
  expect(sent("/stop")).toHaveLength(1);
});

test("an image that was turned: the slot can turn each later one, if the mount was made for this series", async () => {
  granted = ["ImageCreate", "ImageEdit", "ImagingModule", "Setup"];
  let lies = 0;
  let turns = 0;
  const made = view();
  views = {
    "/mounts/7/View": () => ({
      ...made,
      Items: made.Items.map((one) => (one.MountItemNum === 702 ? { ...one, RotateOnAcquire: turns } : one)),
      Documents: [documentOf(5002, 702)].map(({ Document, ...one }) => ({
        ...one,
        Document: { ...Document, DegreesRotated: lies },
      })),
    }),
  };
  open();
  await choose(/Bitewings, 4/);
  await choose(/Sensor in Room 2/);
  await press(START);
  const now = await stream();
  act(() => now.onopen?.());
  now.say({ Is: "Helper", IsConnected: true }, image(2, "Filed"), ready());
  await screen.findByRole("button", { name: "Rotate" });
  expect(screen.queryByRole("button", { name: "Always rotate this slot" })).toBeNull();
  lies = 90;
  instead = [["POST /mountitems/702/RotateOnAcquire", no(409, "not_in_layout")]];
  await press("Rotate");
  await press("Always rotate this slot");
  await screen.findByText(/^Always rotate this slot: /);
  await expectNoAxeFaults();
  instead = [
    [
      "POST /mountitems/702/RotateOnAcquire",
      () => {
        turns = 90;
        return json(200, { MountItemNum: 702, RotateOnAcquire: 90 });
      },
    ],
  ];
  await press("Always rotate this slot");
  await screen.findByText('Slot 2 of "Bitewings, 4" now turns 90 degrees on acquire.');
  expect(sent("/one/mount")).toHaveLength(1);
  expect(sent("/RotateOnAcquire").at(-1)?.body).toEqual({ MountDefNum: expect.any(Number), DegreesRotated: 90 });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Always rotate this slot" })).toBeNull());
});

test("a mount that was there before: nobody knows its layout, so no slot of it is set", async () => {
  granted = ["ImageCreate", "ImageEdit", "ImagingModule", "Setup"];
  views = {
    "/mounts/7/View": () => {
      const made = view();
      const { Document, ...one } = documentOf(5002, 702);
      return { ...made, Documents: [{ ...one, Document: { ...Document, DegreesRotated: 90 } }] };
    },
  };
  await running(image(2, "Filed"), ready());
  await screen.findByRole("button", { name: "Rotate" });
  expect(screen.queryByRole("button", { name: "Always rotate this slot" })).toBeNull();
});

test("a retake: the image goes out of its slot first, then the slot is ordered; it can be taken back", async () => {
  filled = new Map([[702, 5002]]);
  const now = await running(image(2, "Filed"), ready());
  fireEvent.click(place(2));
  await press("Retake");
  await waitFor(() => expect(sent("/target")).toHaveLength(1));
  const names = sent("").map(({ name }) => name);
  expect(names.indexOf("POST /mounts/7/Retake")).toBeLessThan(names.indexOf("POST /app/helper/series/one/target"));
  expect(sent("/Retake")[0]?.body).toEqual({ Session: "Xray", Document: { DocNum: 5002, ETag: '"5002-702"' } });
  expect(sent("/target")[0]?.body?.Next).toEqual([708, 709, 702]);
  now.say(ready(false, { Next: [slot(8), slot(9), slot(2)] }));
  await screen.findByText("Retake: 2");

  await press("Put the image of slot 2 back");
  await waitFor(() => expect(sent("/target")).toHaveLength(2));
  expect(sent("/target")[1]?.body?.Next).toEqual([708, 709]);
  // Not before the helper has said that the slot isn't taken.
  expect(sent("/Place")).toHaveLength(0);
  now.say(ready());
  await waitFor(() => expect(sent("/Place")).toHaveLength(1));
  expect(sent("/Place")[0]?.body).toMatchObject({ Gesture: "Remount", MountItemNum: 702 });
  await waitFor(() => expect(place(2).getAttribute("aria-label")).toBe("Slot 2, taken"));
});

test("the image can't be taken out of its slot: nothing is ordered", async () => {
  filled = new Map([[702, 5002]]);
  instead = [["POST /mounts/7/Retake", no(412, "precondition_failed")]];
  await running(image(2, "Filed"), ready());
  fireEvent.click(place(2));
  await press("Retake");
  await waitFor(() => expect(sent("/Retake")).toHaveLength(1));
  await new Promise((done) => setTimeout(done, 50));
  expect(sent("/target")).toHaveLength(0);
});

test("no connection: the past in the past, and nothing can be pressed; then it goes on", async () => {
  const now = await running(ready(true));
  screen.getByText("The sensor is ready. Slot 7 of 9");
  act(() => now.onerror?.());
  await screen.findByText("No connection.");
  screen.getByText("Last heard of slot 7: it was waiting for the exposure.");
  expect(screen.queryByText(/ready/)).toBeNull();
  expect(place(7).getAttribute("aria-label")).not.toContain("Next image");
  expect(isOff(button("End"))).toBe(true);
  await waitFor(() => expect(streams()).toHaveLength(1), { timeout: 3_000 });
  const again = await stream();
  act(() => again.onopen?.());
  again.say({ Is: "Helper", IsConnected: true });
  expect(screen.queryByText(/The sensor is ready/)).toBeNull();
  again.say(state("Receiving"));
  screen.getByText("Receiving the image");
});

test("an incomplete image lies in its slot and is named so, the series goes on, and the next one lands in the next slot", async () => {
  filled = new Map([[706, 5006]]);
  const now = await running(image(6, "Filed", undefined, 210), ready());
  await screen.findByText("Do not expose slot 6 again before the dentist has looked at it.");
  screen.getByText(/The image is incomplete: 210 rows are missing/, { selector: "[role=alert] *" });
  await waitFor(() => expect(place(6).getAttribute("aria-label")).toBe("Slot 6, taken, Incomplete"));
  expect(place(7).getAttribute("aria-label")).toContain("Next image");
  expect(isOff(button("Skip"))).toBe(false);
  await expectNoAxeFaults();

  filled.set(707, 5007);
  now.say(image(7, "Arrived"), ready(false, { Take: 8, Slot: slot(8), Next: [slot(9)] }), image(7, "Filed"));
  await waitFor(() => expect(place(7).getAttribute("aria-label")).toMatch(/^Slot 7, taken(?!.*Incomplete)/));
  screen.getByText("Do not expose slot 6 again before the dentist has looked at it.");

  // A second exposure is asked about first.
  fireEvent.click(place(6));
  await press("Retake");
  const box = within(await screen.findByRole("dialog", { name: "Retake slot 6?" }));
  fireEvent.click(box.getByRole("button", { name: "Cancel" }));
  expect(sent("/Retake")).toHaveLength(0);
  await press("Retake");
  const again = within(await screen.findByRole("dialog", { name: "Retake slot 6?" }));
  fireEvent.click(again.getByRole("button", { name: "Retake" }));
  await waitFor(() => expect(sent("/Retake")[0]?.body).toMatchObject({ Session: "Xray", Document: { DocNum: 5006 } }));
  await waitFor(() => expect(screen.queryByText(/before the dentist has looked/)).toBeNull());
});

test("the chart lacks the words for an incomplete image: it is filed all the same, and the page says where to type them", async () => {
  filled = new Map([[706, 5006]]);
  await running({ ...image(6, "Filed", undefined, 210), LacksWord: true } as SeriesLine, ready());
  const notice = await screen.findByText(/It is in the chart, but its description doesn't say so/, {
    selector: "[role=alert] *",
  });
  expect(notice.textContent).toContain('type "Incomplete image" there, in Item Info.');
  await waitFor(() => expect(place(6).getAttribute("aria-label")).toBe("Slot 6, taken, Incomplete"));
  expect(place(7).getAttribute("aria-label")).toContain("Next image");
  expect(screen.queryByText(/Unassigned Captures\./)).toBeNull();
});

test("an incomplete image whose slot somebody has taken waits, and says both", async () => {
  await running(image(8, "Waits", undefined, null), ready(false, { Next: [] }));
  screen.getByText("Do not expose slot 8 again before the dentist has looked at it.");
  screen.getByText(/nobody knows how many rows are missing/);
  screen.getByText("An image for slot 8 waits under Unassigned Captures.");
});

test("an image that waits keeps its slot from being taken again, and leads to where it waits", async () => {
  await running(image(8, "Waits"), ready(false, { Next: [] }));
  screen.getByText("An image for slot 8 waits under Unassigned Captures.");
  fireEvent.click(place(8));
  await screen.findByText(/An image for slot 8 waits under Unassigned Captures. Look at it first./);
  expect(sent("/target")).toHaveLength(0);
});

test("all are taken: the empty ones are offered", async () => {
  filled = new Map(Slots.slice(0, 7).map(({ MountItemNum }) => [MountItemNum, MountItemNum + 4000]));
  await running(state("AllTaken", { Slot: null, Next: [] }));
  await press("Take the 2 empty slots");
  await waitFor(() => expect(sent("/target")[0]?.body).toEqual({ Take: 7, Next: [708, 709], AtOnce: false }));
});

// ---- After the last slot ----

const extra = (number: number, State: ImageLine["State"], MissingRows = 0) =>
  ({ ...image(number, State, `extra ${number}`, MissingRows), Slot: null, Extra: number }) as SeriesLine;
const forExtra = { Slot: null, Next: [], Extras: true };
const card = () => screen.getByRole("region", { name: "What the sensor does" });

test("each slot is taken: the sensor is still ready, and what comes lies beside the mount with its number", async () => {
  filled = new Map(Slots.map(({ MountItemNum }) => [MountItemNum, MountItemNum + 4000]));
  const now = await running(ready(true, forExtra));
  const words = await within(card()).findByText(/Each slot is taken\. The sensor is ready for Extra 1/);
  expect(words.closest('[role="status"]')?.textContent).toMatch(/^Still ready/);
  const beside = () => within(screen.getByRole("list", { name: "Beside the mount" }));
  beside().getByText("Next image");
  expect(isOff(button("Skip"))).toBe(true);
  await expectNoAxeFaults();
  // The image is filed, and lies in the mount without a slot.
  now.say(state("Receiving", forExtra));
  expect(within(card()).queryByText("Still ready")).toBeNull();
  out = [5001];
  now.say(extra(1, "Arrived"), state("Opening", { ...forExtra, Take: 8 }));
  beside().getByRole("button", { name: "Extra 1, Filing" });
  now.say(extra(1, "Filed"), ready(true, { ...forExtra, Take: 8 }));
  within(card()).getByText(/The sensor is ready for Extra 2/);
  await beside().findByRole("button", { name: "Extra 1" });
  screen.getByText(/9 of 9 taken, 1 extra beside the mount/);
  const large = within(screen.getByRole("region", { name: "Chosen image" }));
  await large.findByText("Filed beside the mount");
  large.getByText("Extra 1", { selector: "strong" });
  // As in the Windows app an extra isn't taken again: another one is.
  expect(large.queryByRole("button", { name: "Retake" })).toBeNull();
  // While another image is looked at, it still says so.
  fireEvent.click(place(3));
  await large.findByText("Slot 3");
  within(card()).getByText("Still ready");
  fireEvent.click(beside().getByRole("button", { name: "Extra 1" }));
  await large.findByText("Extra 1", { selector: "strong" });
  // Nobody took an image for half an hour.
  now.say(state("Stopping", forExtra));
  within(card()).getByText(/The sensor isn't ready now/);
  now.say({ Is: "Over" });
  within(card()).getByText("The series is over. The sensor isn't ready any more");
  expect(within(card()).queryByText("Still ready")).toBeNull();
  expect(beside().queryByText("Next image")).toBeNull();
});

test("an exposure comes while a skipped slot is ordered: it is the extra's, and the slot is next", async () => {
  filled = new Map(
    Slots.filter(({ MountItemNum }) => MountItemNum !== 703).map((one) => [one.MountItemNum, one.MountItemNum + 4000]),
  );
  const now = await running(ready(true, forExtra));
  await within(card()).findByText(/Only slot 3 is still empty\. The sensor is ready for Extra 1/);
  fireEvent.click(place(3));
  await waitFor(() => expect(sent("/target")[0]?.body).toEqual({ Take: 7, Next: [703], AtOnce: true }));
  // The sensor was for the extra when it was exposed.
  now.say(state("Receiving", { ...forExtra, Next: [Slots[2]] }));
  expect(place(3).getAttribute("aria-label")).not.toMatch(/Next image/);
  out = [5001];
  now.say(extra(1, "Arrived"), extra(1, "Filed"), ready(true, { Take: 8, Slot: Slots[2], Next: [], Extras: true }));
  await screen.findByText("Extra 1", { selector: "strong" });
  await screen.findByText("Filed beside the mount");
  within(card()).getByText("The sensor is ready. Slot 3 of 9");
  expect(place(3).getAttribute("aria-label")).toMatch(/^Slot 3, empty, Next image/);
  expect(screen.queryByText(/The helper was further already/)).toBeNull();
});

test("a retake while the sensor waits for an extra goes before it; an extra with rows missing says which it is", async () => {
  filled = new Map(Slots.map(({ MountItemNum }) => [MountItemNum, MountItemNum + 4000]));
  out = [5001];
  await running(extra(1, "Filed", 12), ready(false, { ...forExtra, Take: 8 }));
  await within(card()).findByText("Still waiting for X-rays");
  screen.getByText("Do not expose again for Extra 1 before the dentist has looked at it.");
  fireEvent.click(place(2));
  await press("Retake");
  await waitFor(() => expect(sent("/target")[0]?.body).toEqual({ Take: 8, Next: [702], AtOnce: true }));
});

// ---- Handed over again ----

const handed = (Image: string, MissingRows = 0): Capture => ({
  ...(waiting().find(({ Came }) => Came === "Again") as Capture),
  ...{ Image, MissingRows, PatNum: 912, MountNum: 7 },
});
const again = (...all: readonly Capture[]) => {
  views["/app/captures"] = () => ({ Captures: [handed("of somebody else"), ...all], Away: [] });
  const lines = all.map(({ Image, MissingRows }) => image(7, "Waits", Image, MissingRows));
  return [...lines, failed("HandedOver", { MayBeExposed: true })];
};
const one = () => screen.findByRole("region", { name: "An image that was handed over again" });

test("one that is handed over again is placed by whoever takes the series, once it has been looked at", async () => {
  const now = await running(...again(handed("a1"), handed("a2")));
  const shown = within(await one());
  shown.getByText("Place it in slot 7 only if it is Ines Demo's image.");
  shown.getByText("1 more was handed over.");
  // Nobody presses by habit what has just come up.
  await shown.findByRole("img", { name: "The X-ray that waits" });
  expect(isOff(shown.getByRole("button", { name: "Place it in slot 7" }))).toBe(true);
  await expectNoAxeFaults();
  instead = [["POST /app/captures/a1/Assign", () => json(200, { DocNum: 4707, PatNum: 912, LacksWord: false })]];
  await press("Place it in slot 7");
  await waitFor(() => expect(sent("/a1/Assign")[0]?.body).toEqual({ To: "Slot", IsTheirs: true }));
  // It is in the slot: the other one could only lie beside the mount, and nothing is exposed again.
  filled = new Map([[707, 4707]]);
  again(handed("a2"));
  now.say({ ...image(7, "Filed", "a1"), DocNum: 4707 } as SeriesLine);
  await within(card()).findByText(/Slot 7 has its image now, so it isn't taken again/);
  const other = within(await one());
  await other.findByRole("button", { name: "Place it beside the mount" });
  fireEvent.click(other.getByRole("button", { name: "Leave it under Unassigned Captures" }));
  expect(screen.queryByRole("region", { name: "An image that was handed over again" })).toBeNull();
  await press("Go on");
  await waitFor(() => expect(sent("/again")[0]?.body).toEqual({ How: "GoOn" }));
  expect(sent("/target")[0]?.body).toEqual({ Take: 7, Next: [708, 709], AtOnce: false });
});

test("one with rows missing is placed as it is, and a refusal is said", async () => {
  await running(...again(handed("a1", 210)));
  const shown = within(await one());
  shown.getByText("The image is incomplete: 210 rows are missing.");
  instead = [["POST /app/captures/a1/Assign", no(409, "patient_unknown")]];
  await press("Place it in slot 7 as it is");
  await waitFor(() => expect(sent("/a1/Assign")[0]?.body).toEqual({ To: "Slot", IsTheirs: true, AsItIs: true }));
  await shown.findByText(/Nobody knows whose image this is/);
});

// ---- Nothing was taken ----

const begunNow = async () => {
  open();
  await choose(/Bitewings, 4/);
  await choose(/Sensor in Room 2/);
  await press(START);
  const now = await stream();
  act(() => now.onopen?.());
  now.say({ Is: "Helper", IsConnected: true }, ready());
  await screen.findByRole("group", { name: "Bitewings, 9" });
  return now;
};

test("a mount that was made for the series goes again when nothing came", async () => {
  const now = await begunNow();
  now.say({ Is: "Over" });
  await screen.findByText("So the mount that was made for it was removed again.");
  expect(sent("/Discard")).toEqual([{ name: "POST /mounts/7/Discard", body: { Reason: "SessionEmpty" } }]);
  expect(screen.queryByRole("button", { name: "Open the mount" })).toBeNull();
  await expectNoAxeFaults();
});

test.each([
  ["an image waits for a person", [image(7, "Waits")]],
  ["the sensor's software may hold one", [failed("Crashed", { MayHold: true, MayBeExposed: true })]],
])("it stays when %s", async (_, lines) => {
  const now = await begunNow();
  now.say(...lines, { Is: "Over" });
  await screen.findByRole("button", { name: "Open the mount" });
  expect(sent("/Discard")).toHaveLength(0);
});

test("a mount that was there before stays, also an empty one", async () => {
  const now = await running(ready());
  now.say({ Is: "Over" });
  await screen.findByRole("button", { name: "Open the mount" });
  expect(sent("/Discard")).toHaveLength(0);
});

test.each([
  [true, "true"],
  [false, "false"],
])("the mount opens in Adjust when it has Adj Mode After Series (%s)", async (AdjModeAfterSeries, pressed) => {
  views["/mounts/7/View"] = () => ({ ...view(), Mount: { ...view().Mount, AdjModeAfterSeries } });
  const now = await running(ready());
  filled = new Map([[707, 5007]]);
  now.say(image(7, "Filed"), { Is: "Over" });
  await press("Open the mount");
  const adjust = await screen.findByRole("button", { name: "Adjust" }, { timeout: 4_000 });
  expect(adjust.getAttribute("aria-pressed")).toBe(pressed);
});

test("leaving is asked about while it runs, and not once it is over", async () => {
  const now = await running(ready());
  fireEvent.click(screen.getByRole("link", { name: "Chart" }));
  await screen.findByRole("dialog", { name: "Leave while X-rays are taken?" });
  fireEvent.click(button("Stay"));
  expect(location.pathname).toBe("/patients/912/capture");
  expect(streams()).toHaveLength(1);
  now.say({ Is: "Over" });
  screen.getByText("The series is over. The sensor isn't ready any more");
  await expectNoAxeFaults();
  beside = { ...beside, Of: { ...of, Slots, IsOver: true } };
  fireEvent.click(button("Back to the start"));
  await startPage();
  expect(streams()).toHaveLength(0);
});

test("the arrow keys go from slot to slot, and order nothing", async () => {
  await running(ready());
  place(1).focus();
  fireEvent.keyDown(place(1), { key: "ArrowRight" });
  expect(document.activeElement).toBe(place(2));
  fireEvent.keyDown(place(2), { key: "ArrowLeft" });
  expect(document.activeElement).toBe(place(1));
  expect(sent("/target")).toHaveLength(0);
});
