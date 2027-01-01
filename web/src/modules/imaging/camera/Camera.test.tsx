// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame with a camera that isn't one: it gives a photo whenever it is asked, and the comparing says what the test lets it say.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import type { Found } from "./near";

const made = vi.hoisted(() => ({
  open: [] as (string | null)[],
  stopped: 0,
  taken: 0,
  refuse: null as unknown,
  lie: { turn: 0 as 0 | 90, isFlipped: false },
  tell: null as ((found: object, moved: number) => void) | null,
}));
vi.mock("./device", async (original) => ({
  ...(await original<typeof import("./device")>()),
  openCamera: async (id: string | null) => {
    if (made.refuse) throw made.refuse;
    made.open.push(id);
    return {
      ...{
        stream: Object.assign(new MediaStream(), { getTracks: () => [] }),
        name: "Made-up camera",
        deviceId: id ?? "a",
      },
      take: async () => {
        made.taken++;
        return { file: new Blob(["photo"], { type: "image/jpeg" }), lie: made.lie, width: 4000, height: 3000 };
      },
      stop: () => {
        made.stopped++;
      },
    };
  },
  cameras: async () => [
    { id: "a", name: "Back" },
    { id: "b", name: "Intraoral" },
  ],
}));
vi.mock("./small", () => ({ smallOf: () => ({ g: new Float32Array(4), w: 2, h: 2 }) }));
vi.mock("./comparing", () => ({
  compare: (_earlier: unknown, _look: unknown, tell: (found: object, moved: number) => void) => {
    made.tell = tell;
    return () => {
      made.tell = null;
    };
  },
}));

giveSizes();
const lists: Record<string, unknown[]> = {
  Defs: [
    { DefNum: 101, Category: "ImageCats", ItemOrder: 0, ItemName: "Forms", ItemValue: "", IsHidden: false },
    { DefNum: 103, Category: "ImageCats", ItemOrder: 1, ItemName: "Photos", ItemValue: "", IsHidden: false },
  ],
};
const views = [
  { DocNum: 31, Label: "Front", DocCategory: 103, DateCreated: "2026-06-01T09:00:00-07:00", IsFlipped: false },
  { DocNum: 32, Label: "Upper", DocCategory: 103, DateCreated: "2026-06-01T09:01:00-07:00", IsFlipped: true },
];
const session = {
  ...{ SessionId: "s1", CsrfToken: "secret", User: { UserNum: 1, UserName: "Fran Dummy" }, Version: "0" },
  ...{ EndsAt: "2099-01-12T22:00:00Z", IdleMinutes: 20, Workstation: { Name: "ROOM-2", IsShared: false } },
};
const layout = {
  MountDefs: [{ MountDefNum: 2, Description: "Our photos", ItemOrder: 0, DefaultCat: 103, FlipOnAcquire: false }],
  MountItemDefs: [1, 2].map((ItemOrder) => ({
    ...{ MountItemDefNum: 20 + ItemOrder, MountDefNum: 2, ItemOrder, RotateOnAcquire: 0 },
    ...{ ToothNumbers: "", TextShowing: ItemOrder === 2 ? "Left" : "" },
  })),
  MountItemDefGuides: [
    { MountItemDefGuideNum: 1, MountItemDefNum: 21, GuideLabel: "Smile", IsMirror: false, SlotKind: "Intraoral" },
  ],
};
let granted: string[];
/** The mount with one slot: which photo is in it. */
let inSlot: number | null;
let filed: number;
let now: { views: object[]; isAway: boolean };
let asked: { name: string; query: URLSearchParams; body: Record<string, unknown> | undefined }[];
const captures = () => asked.filter(({ name }) => name === "POST /documents/Captures").map(({ body }) => body);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function serve(address: string, { method = "GET", body }: RequestInit = {}): Promise<Response> {
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  const name = `${method} ${path}`;
  const given = typeof body === "string" ? JSON.parse(body) : undefined;
  if (now.isAway && method === "POST" && path.startsWith("/documents/")) throw new TypeError("Failed to fetch");
  asked.push({ name, query: url.searchParams, body: given });
  if (path === "/app/session") return json(session);
  if (path === "/auth/me") return json({ Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return json({ TimeZone: "America/Los_Angeles", Parts: [] });
  if (path === "/patients/Search") {
    const one = { PatNum: 912, LName: "Demo", FName: "Ines", Birthdate: "1979-03-14", Age: 47, MayOpen: true };
    return json({
      Items: [{ ...one, PatStatus: "Patient" }],
      HasMore: false,
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/referencedata") {
    const Items = (url.searchParams.get("Lists") ?? "")
      .split(",")
      .map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] }));
    return json({ Items, ServerDateTime: new Date().toISOString() });
  }
  if (path.startsWith("/imagesmodules/"))
    return json({
      ...{ PatNum: 912, Family: { Members: [{ PatNum: 912, PatStatus: "Patient" }] } },
      Capture: { ProvNumRadiograph: null, Views: now.views },
    });
  if (/^\/documents\/\d+\/File$/.test(path)) return new Response(new Blob(["x"], { type: "image/jpeg" }));
  if (name === "POST /documents/Files") return json({ FileName: "x.jpg", FileKey: "k" }, 201);
  if (name === "POST /documents/Captures") {
    filed += 1;
    if (given.MountItemNum) inSlot = filed;
    return json({ Document: { DocNum: filed }, IsRepeated: false }, 201);
  }
  if (name === "POST /mounts/FromDef") return json({ MountNum: 50, PatNum: 912 }, 201);
  // As the API does: the patient belongs to other questions than this one.
  if (path === "/mounts/50/View" && url.search) return json({ type: "", title: "No", status: 400, code: "bad" }, 400);
  if (path === "/mounts/50/View")
    return json({
      ...{
        Mount: { MountNum: 50, PatNum: 912 },
        Items: [1, 2].map((ItemOrder) => ({ MountItemNum: 500 + ItemOrder, ItemOrder })),
        Guides: [],
      },
      Documents: inSlot ? [{ Document: { DocNum: inSlot, MountItemNum: 501 }, ETag: `"${inSlot}"` }] : [],
    });
  if (name === "POST /mounts/50/Retake") {
    if (given.Document.DocNum === inSlot) inSlot = null;
    return json({ MountNum: 50, Documents: [] });
  }
  return json({ type: "about:blank", title: "Made up", status: 404, code: "not_found" }, 404);
}

beforeEach(() => {
  Object.assign(made, { open: [], stopped: 0, taken: 0, refuse: null, tell: null, lie: { turn: 0, isFlipped: false } });
  granted = ["ImageCreate", "ImagingModule"];
  inSlot = null;
  filed = 900;
  for (const name of Object.keys(layout)) delete lists[name];
  now = { views, isAway: false };
  asked = [];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: async () => {} });
  for (const [name, size] of [
    ["videoWidth", 1600],
    ["videoHeight", 1200],
  ] as const)
    Object.defineProperty(HTMLVideoElement.prototype, name, { configurable: true, get: () => size });
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const open = (query = "") => {
  history.replaceState(null, "", `/patients/912/camera${query}`);
  render(<Frame />);
};
const live = async () => {
  const film = await screen.findByLabelText("Live picture of the camera");
  fireEvent(film, new Event("loadedmetadata"));
  return film;
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const fit: Found = { x: 0, y: 0, deg: 0, zoom: 1, score: 0.9 };
/** What the comparing says, so many times. */
const say = (found: Found, times = 1) =>
  act(async () => {
    for (let i = 0; i < times; i++) made.tell?.(found, 0);
  });
const compared = () => waitFor(() => expect(made.tell).not.toBeNull());

test("the same views as last time: each is taken by itself when it fits, and filed with what belongs to it", async () => {
  open();
  await live();
  await compared();
  expect(asked.find(({ name }) => name.endsWith("/31/File"))?.query.get("Drawn")).toBe("View");
  await expectNoAxeFaults();
  await say({ ...fit, zoom: 1.3 });
  screen.getByText("A little closer");
  await say(fit, 3);
  await screen.findByAltText("What was just taken");
  press("Next");
  const film = await live();
  // This one was taken in a mirror, so it shows as the earlier one does.
  expect(film.style.transform).toContain("scaleX(-1)");
  await compared();
  made.lie = { turn: 90, isFlipped: false };
  await say(fit, 3);
  await screen.findByAltText("What was just taken");
  press("Next");
  await screen.findByText("2 photos are filed. Nothing else to do.", undefined, { timeout: 3_000 });
  expect(captures()).toMatchObject([
    { PatNum: 912, ViewOfDocNum: 31, DegreesRotated: 0, IsFlipped: false, ImgType: "Photo", Description: "Front" },
    { PatNum: 912, ViewOfDocNum: 32, DegreesRotated: 270, IsFlipped: true, Images: [{ DocCategory: 103 }] },
  ]);
  expect(made.stopped).toBe(made.open.length);
  await expectNoAxeFaults();
});

test("a view named by a mount's text shows no birth date and no number to who may not see them, and is filed as it is called", async () => {
  const Label = "Front, born 3/17/1984, SSN 000-45-1234";
  now.views = [
    { ...views[0], Label },
    { ...views[1], Label: "Upper [Birthdate]" },
  ];
  open();
  await live();
  const strip = () => within(screen.getByRole("list", { name: "Views" })).getAllByRole("button");
  expect(strip().map((one) => one.textContent)).toEqual(["Front, born x/xx/xxxx, SSN xxx-xx-1234", "Upper xx/xx/xxxx"]);
  expect(document.body.textContent).not.toMatch(/1984|000-45/);
  press("Take now");
  await screen.findByAltText("What was just taken");
  expect(document.body.textContent).not.toMatch(/1984|000-45/);
  press("Next");
  await live();
  press("Close");
  await screen.findByText("1 photo is filed. Nothing else to do.", undefined, { timeout: 3_000 });
  expect(captures()).toMatchObject([{ Description: Label }]);
  cleanup();
  granted = [...granted, "PatientDOBView", "PatientSSNView"];
  open();
  await live();
  await waitFor(() => expect(strip()[0]?.textContent).toBe(Label));
});

test("Again takes it once more, nothing of the first is filed; who does nothing goes on", async () => {
  open();
  await live();
  press("Take now");
  await screen.findByAltText("What was just taken");
  press("Again");
  await live();
  await compared();
  // Not at once, or Again would be answered with the same photo.
  await say(fit, 4);
  expect(made.taken).toBe(1);
  press("Take now");
  await screen.findByAltText("What was just taken");
  await waitFor(() => expect(screen.queryByAltText("What was just taken")).toBeNull(), { timeout: 5_000 });
  await live();
  press("Close");
  await screen.findByText("1 photo is filed. Nothing else to do.", undefined, { timeout: 3_000 });
  expect(captures()).toHaveLength(1);
}, 15_000);

test("who comes back to a view that was taken reads at once what becomes of both photos", async () => {
  open();
  await live();
  press("Take now");
  await screen.findByAltText("What was just taken");
  press("Next");
  await live();
  const words = /^Front is taken\. A new photo comes beside the one before; both stay in the chart\./;
  expect(screen.queryByText(words)).toBeNull();
  press(/^Front ?, taken$/);
  await screen.findByText(words);
});

test("a mount: a view taken again is in the slot, and the photo before leaves it only when the new file is there", async () => {
  granted.push("ImageEdit");
  now.views = [];
  Object.assign(lists, layout);
  open();
  const take = async () => {
    await live();
    press("Take now");
    await screen.findByAltText("What was just taken");
    press("Next");
  };
  await take();
  await live();
  await screen.findByText("1 photo filed");
  press(/^Smile ?, taken$/);
  await screen.findByText(
    "Smile is taken. A new photo takes its place; the one before stays in the mount, beside the slots.",
  );
  await take();
  await live();
  press("Close");
  await screen.findByText("2 photos are filed. Nothing else to do.", undefined, { timeout: 3_000 });
  const saves = asked.map(({ name }) => name).filter((name) => /^POST .*(FromDef|Files|Captures|Retake)$/.test(name));
  expect(saves.map((name) => name.split("/").at(-1))).toEqual([
    ...["FromDef", "Files", "Captures", "Files", "Retake", "Captures"],
  ]);
  expect(asked.find(({ name }) => name.endsWith("/Retake"))?.body).toEqual({
    Document: { DocNum: 901, ETag: '"901"' },
    Session: "Camera",
  });
  expect(captures()).toMatchObject([
    { MountNum: 50, MountItemNum: 501 },
    { MountNum: 50, MountItemNum: 501 },
  ]);
  expect(inSlot).toBe(902);
});

test("without an earlier picture: the usual views with an outline, by the button only", async () => {
  now.views = [];
  open();
  await live();
  const strip = within(screen.getByRole("list", { name: "Views" }));
  expect(strip.getAllByRole("button").map((one) => one.textContent)).toEqual([
    ...["Front", "Left", "Right", "Upper", "Lower"],
  ]);
  screen.getByText("Bring the teeth onto the outline, then press Take now");
  expect(made.tell).toBeNull();
  expect(screen.queryByRole("button", { name: "Hide the earlier picture" })).toBeNull();
});

test("the earlier picture can be taken away and shown again, and another camera chosen", async () => {
  open();
  await live();
  await compared();
  press("Hide the earlier picture");
  press("Show the earlier picture");
  screen.getByRole("slider", { name: /Earlier picture/ });
  fireEvent.change(await screen.findByLabelText("Camera"), { target: { value: "1" } });
  await waitFor(() => expect(made.open).toEqual([null, "b"]));
  expect(made.stopped).toBe(1);
  expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain("Intraoral");
});

test("no network: it says so, asks who leaves with the number of photos, and files them when it is back", async () => {
  open();
  await live();
  now.isAway = true;
  for (const _ of views) {
    press("Take now");
    await screen.findByAltText("What was just taken");
    press("Next");
    if (_ !== views.at(-1)) await live();
  }
  await screen.findByText(/No answer from the server/);
  fireEvent.click(screen.getByRole("link", { name: "Show them in Imaging" }));
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("2 photos aren't in the chart yet and will be lost.");
  fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
  now.isAway = false;
  act(() => void window.dispatchEvent(new Event("online")));
  await screen.findByText("2 photos are filed. Nothing else to do.", undefined, { timeout: 8_000 });
  expect(captures()).toHaveLength(2);
}, 20_000);

test("the browser says no: what to do, and another try", async () => {
  made.refuse = new DOMException("no", "NotAllowedError");
  open();
  await screen.findByText("The browser doesn't let this page use the camera");
  await expectNoAxeFaults();
  made.refuse = null;
  press("Retry");
  await live();
});

test("without Image Create no camera goes on", async () => {
  granted = ["ImagingModule"];
  open();
  await screen.findByText(/You need the permission/);
  expect(made.open).toEqual([]);
});

test("the camera goes off when nobody is signed in any more", async () => {
  open();
  await live();
  act(() => setSession(null));
  await waitFor(() => expect(made.stopped).toBe(1));
});
