// SPDX-License-Identifier: AGPL-3.0-or-later
// The ready ones above the images, the one press, and the page on which one is changed: in the app's frame, with the made-up web server.
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults } from "../../../ui/testing";
import { begin } from "../made-up/answers.mjs";
import { withImageLists } from "../made-up/images.mjs";
import { giveRoom } from "../testing";
import type { Item } from "./server";

giveRoom();
// The whole app is loaded here, which takes its time on a computer with much to do.
configure({ asyncUtilTimeout: 25_000 });
vi.setConfig({ testTimeout: 60_000 });
const patients = [912, 913].map((PatNum) => ({
  PatNum,
  LName: "Sample",
  FName: PatNum === 912 ? "Anna" : "Theo",
  PatStatus: "Patient",
  Age: 41,
  MayOpen: true,
}));
let features: string[];
let permissions: string[];
/** Every request, as it was sent. */
let asked: { name: string; query: URLSearchParams; isOpening: boolean; key: string | null }[];
let saves: { PatNum: number; Items: Item[]; Notify: boolean }[];
/** What the next saves come to, in place of the usual. */
let instead: ("lost" | { status: number; code: string })[];
let answers: ReturnType<typeof begin>;

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const url = new URL(address, "http://localhost");
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  const sent = new Headers(headers);
  const key = sent.get("Idempotency-Key");
  asked.push({ name, query: url.searchParams, isOpening: !sent.has("Openpms-Background"), key });
  if (name === "GET /app/session")
    return json(200, {
      SessionId: "s1",
      CsrfToken: "secret",
      User: { UserNum: 1, UserName: "Dr. Example" },
      EndsAt: "2027-01-12T22:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "ROOM-1", IsShared: false, HasHelper: false },
      Version: "0",
    });
  if (name === "POST /patients/Search") return json(200, { Items: patients, HasMore: false });
  if (name === "GET /auth/me") return json(200, { Permissions: permissions.map((PermType) => ({ PermType })) });
  if (name === "GET /capabilities")
    return json(200, {
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "core", Resources: [{ Path: "/imageshares", Since: "1.1", Features: features }] }],
    });
  if (name === "GET /referencedata") {
    const names = url.searchParams.get("Lists")?.split(",") ?? [];
    return json(200, withImageLists({ Items: names.map((Name) => ({ Name, Version: "1", Rows: [] })) }));
  }
  if (/popups/i.test(name)) return json(200, { Items: [] });
  const given = typeof body === "string" ? JSON.parse(body) : undefined;
  if (name === "POST /imageshares/Save") {
    const now = instead.shift();
    if (now === "lost") throw new TypeError("Failed to fetch");
    if (now) return json(now.status, { type: "about:blank", title: "No", ...now });
    saves.push(given);
  }
  for (const size of ["Longest", "Colors"]) if (url.searchParams.has(size)) url.searchParams.set(size, "8");
  try {
    const session = { user: { has: permissions } };
    const request = { headers: {} };
    const answer = { setHeader: () => {} };
    const made = await answers({
      name,
      method,
      url,
      query: url.searchParams,
      given,
      body: given,
      session,
      request,
      answer,
    });
    if (!made) return json(204);
    if (made.bytes) return new Response(made.bytes, { headers: { "Content-Type": made.type ?? "" } });
    return json(200, made.body ?? {});
  } catch (error) {
    const { problem } = error as { problem?: { status: number } };
    if (!problem) throw error;
    return json(problem.status, problem);
  }
}

beforeEach(() => {
  features = ["ImageShares"];
  permissions = ["ImagingModule", "ImageCreate", "ImageEdit", "ImageShare"];
  asked = [];
  saves = [];
  instead = [];
  answers = begin({ patients, change: () => {} });
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(readonly seen: (entries: { isIntersecting: boolean }[]) => void) {}
      observe() {
        queueMicrotask(() => this.seen([{ isIntersecting: true }]));
      }
      disconnect() {}
    },
  );
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open(address = "/patients/912/images") {
  window.history.replaceState(null, "", address);
  render(<Frame />);
}
const card = () => screen.findByRole("region", { name: "Before and after, ready" });
const sharesAsked = () =>
  asked.filter(({ name, query }) => name === "GET /imagesmodules/912" && /Shares/.test(query.get("Parts") ?? ""));

test("what is ready stands there finished, and one press gives the patient all its views", async () => {
  await open();
  const ready = within(await card());
  ready.getByText("Your upper front tooth");
  ready.getByText(/11\/03\/2026 and 12\/15\/2026 · 2 views/);
  ready.getByText("Anna Sample will see this in the patient portal. Nobody else in the family.");
  ready.getByText(/Made by itself\. Colors as the camera took them, nothing touched up\./);
  fireEvent.click(ready.getByRole("button", { name: "Share all 2 with Anna Sample" }));
  await screen.findByText(/Shared with Anna Sample\.$/);
  expect(saves).toEqual([
    {
      PatNum: 912,
      Items: [
        { Do: "Share", ComparisonNum: 41, Version: "v41" },
        { Do: "Share", ComparisonNum: 42, Version: "v42" },
      ],
      Notify: true,
    },
  ]);
  // It stays, and says what became of it, with the way back.
  const shared = within(await screen.findByRole("region", { name: "Before and after" }));
  shared.getByText(/Not opened yet/);
  fireEvent.click(shared.getByRole("button", { name: "Stop sharing" }));
  await screen.findByText(/No longer shared/);
  expect(saves[1]?.Items.map((one) => one.Do)).toEqual(["Stop", "Stop"]);
  await card();
});

test("what isn't sure is told apart, says why, and is never shared along", async () => {
  await open();
  await card();
  const line = screen.getByText(/to look at:/).closest("p") as HTMLElement;
  expect(line.textContent).toContain("One was taken from another angle.");
  fireEvent.click(screen.getByRole("button", { name: /^Share all/ }));
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]?.Items).toHaveLength(2);
  screen.getByText(/to look at:/);
});

test("the slider goes by keys, and says in words where it is", async () => {
  await open();
  const ready = await card();
  const slider = within(ready).getByRole("slider", { name: "Slide between Before and After" });
  expect(slider.getAttribute("aria-valuetext")).toBe("Before on the left 68 percent, After on the rest");
  fireEvent.change(slider, { target: { value: "0" } });
  expect(slider.getAttribute("aria-valuetext")).toBe("Only After");
  // Each side was asked for with its own frame, drawn for a before and after and never as the file itself.
  await waitFor(() => expect(asked.filter(({ query }) => query.get("Drawn") === "Comparison")).toHaveLength(2));
  for (const { query } of asked.filter(({ name }) => /\/File$/.test(name))) {
    expect(query.get("Drawn")).toBe("Comparison");
    expect(query.get("Frame")?.split(",")).toHaveLength(6);
  }
  await expectNoAxeFaults(ready);
});

test("a server that can't is asked for nothing", async () => {
  features = [];
  await open();
  await screen.findByRole("navigation", { name: "Images of this patient" });
  expect(sharesAsked()).toHaveLength(0);
  expect(screen.queryByText(/Before and after/)).toBeNull();
});

test("without the right the button stays and names it; ending needs only the right to edit", async () => {
  permissions = ["ImagingModule", "ImageEdit"];
  await open();
  const ready = within(await card());
  const share = ready.getByRole("button", { name: /^Share all/ });
  expect(share.getAttribute("aria-disabled")).toBe("true");
  await waitFor(() => expect(document.body.textContent).toContain('"Share Images With Patients"'));
  fireEvent.click(share);
  expect(saves).toHaveLength(0);
});

test("a practice that can't share is told so before the press, and the before and after is there all the same", async () => {
  const real = answers;
  answers = async (one) => {
    const made = await real(one);
    return (one as { query: URLSearchParams }).query.get("Parts") === "Shares" && made?.body
      ? { body: { ...made.body, CannotShare: "ImagesInDatabase" } }
      : made;
  };
  await open();
  const ready = within(await card());
  const share = ready.getByRole("button", { name: /^Share all/ });
  expect(share.getAttribute("aria-disabled")).toBe("true");
  expect(document.body.textContent).toContain("This practice keeps them in the database.");
  fireEvent.click(share);
  ready.getByRole("button", { name: "Look closer" });
  expect(saves).toHaveLength(0);
});

test("a lost answer closes the page, and the very same save goes once more with its key", async () => {
  instead = ["lost"];
  await open();
  fireEvent.click(within(await card()).getByRole("button", { name: /^Share all/ }));
  const again = await screen.findByRole("button", { name: "Save again" });
  expect(saves).toHaveLength(0);
  fireEvent.click(again);
  await screen.findByText(/Shared with Anna Sample\.$/);
  const keys = asked.filter(({ name }) => name === "POST /imageshares/Save").map(({ key }) => key);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(new Set(keys).size).toBe(1);
});

test("a no is said, and nothing seems shared", async () => {
  instead = [{ status: 409, code: "patient_inactive" }];
  await open();
  const ready = within(await card());
  fireEvent.click(ready.getByRole("button", { name: /^Share all/ }));
  await ready.findByRole("alert");
  ready.getByRole("button", { name: /^Share all/ });
});

const stage = () => screen.findByRole("group", { name: /^Move Before/ });

test("looking closer: what is moved, cropped and undone is what is saved", async () => {
  await open();
  fireEvent.click(within(await card()).getByRole("button", { name: "Look closer" }));
  const place = await stage();
  expect(window.location.search).toBe("?comparison=41");
  fireEvent.keyDown(place, { key: "ArrowRight" });
  fireEvent.keyDown(place, { key: "ArrowRight" });
  fireEvent.click(screen.getByRole("button", { name: "Flip" }));
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  fireEvent.keyDown(screen.getByRole("button", { name: "Crop: Left edge" }), { key: "ArrowRight", shiftKey: true });
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "Save without sharing" }));
  await waitFor(() => expect(saves).toHaveLength(1));
  const [item] = saves[0]?.Items ?? [];
  if (item?.Do !== "SaveComparison") throw new Error("Another save");
  const { Before, After, AspectRatio = 0, ...rest } = item.Comparison;
  expect(rest).toMatchObject({
    ComparisonNum: 41,
    Version: "v41",
    LinedUpBy: "Person",
    Title: "Your upper front tooth",
  });
  // The left edge went in by a fiftieth.
  expect(AspectRatio).toBeCloseTo(1.5 * 0.98);
  expect(After.Frame?.Width).toBeCloseTo(0.84 * 0.98);
  expect(Before.Frame?.IsFlipped).toBe(true);
  expect(Before.Frame?.Width).toBeCloseTo(0.84 * 0.78 * 0.98);
  await screen.findByRole("navigation", { name: "Images of this patient" });
});

test("Reset is what the server had, and Share sends what shows", async () => {
  await open("/patients/912/images?comparison=41");
  const place = await stage();
  // By a link this read is the opening of the patient.
  expect(sharesAsked()[0]?.isOpening).toBe(true);
  fireEvent.keyDown(place, { key: "+" });
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Title" }), { target: { value: "Your smile" } });
  fireEvent.click(screen.getByRole("button", { name: "Share with Anna Sample" }));
  await waitFor(() => expect(saves).toHaveLength(1));
  const [item] = saves[0]?.Items ?? [];
  if (item?.Do !== "Share" || !("Comparison" in item)) throw new Error("Another save");
  expect(item.Comparison).toMatchObject({ Title: "Your smile", LinedUpBy: "Server", AspectRatio: 1.5 });
  expect(item.Comparison.Before.Frame?.Width).toBeCloseTo(0.84 * 0.78);
});

test("Closer is the server's second frame, only where it has one, and can be undone", async () => {
  await open("/patients/912/images?comparison=41");
  await stage();
  fireEvent.click(screen.getByRole("button", { name: "Closer" }));
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  fireEvent.click(screen.getByRole("button", { name: "Redo" }));
  fireEvent.click(screen.getByRole("button", { name: "Share with Anna Sample" }));
  await waitFor(() => expect(saves).toHaveLength(1));
  const [item] = saves[0]?.Items ?? [];
  if (item?.Do !== "Share" || !("Comparison" in item)) throw new Error("Another save");
  expect(item.Comparison).toMatchObject({ LinedUpBy: "Server", AspectRatio: 4 / 3 });
  // Each picture got its own frame, in the same proportion as before.
  expect(item.Comparison.After.Frame?.Width).toBeCloseTo(0.34);
  expect(item.Comparison.Before.Frame?.Width).toBeCloseTo(0.34 * 0.78);
  cleanup();
  await open("/patients/912/images?comparison=43");
  await stage();
  expect(screen.queryByRole("button", { name: "Closer" })).toBeNull();
});

test("two places marked in both pictures go to the server, by keys too", async () => {
  await open("/patients/912/images?comparison=43");
  await stage();
  fireEvent.click(screen.getAllByRole("button", { name: "Match points" })[0] as HTMLElement);
  const line = () => screen.getByRole("button", { name: "Line up" });
  expect(line().getAttribute("aria-disabled")).toBe("true");
  for (const name of [/^Before: arrow/, /^After: arrow/]) {
    const pane = screen.getByRole("group", { name });
    fireEvent.keyDown(pane, { key: "Enter" });
    fireEvent.keyDown(pane, { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(pane, { key: "Enter" });
  }
  fireEvent.click(line());
  await stage();
  const query = asked.findLast(({ query }) => query.has("ComparePoints"))?.query;
  expect(query?.get("CompareDocNums")).toBe("805,802");
  expect(query?.get("ComparePoints")).toBe("0.5,0.5,0.5,0.5,0.55,0.5,0.55,0.5");
});

const tree = () => screen.findByRole("tree");
const row = (name: RegExp) => within(screen.getByRole("tree")).getByRole("treeitem", { name });
const choose = async (...names: RegExp[]) => {
  await tree();
  fireEvent.click(screen.getByRole("button", { name: "Expand All" }));
  for (const [at, name] of names.entries()) fireEvent.click(row(name), { ctrlKey: at > 0 });
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("an image of one's own choice: two presses, with words; then it is marked, and ended the same way", async () => {
  await open();
  await choose(/Smile, front/);
  press("Share with patient...");
  const share = () => screen.getByRole("button", { name: "Share with Anna Sample" });
  await screen.findByRole("img", { name: /^As the patient sees it/ });
  await waitFor(() => expect(share().getAttribute("aria-disabled")).not.toBe("true"));
  // Drawn as the patient gets it, and not the file.
  expect(asked.some(({ name, query }) => /\/File$/.test(name) && query.get("Drawn") === "Patient")).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Words for the patient" }), {
    target: { value: "Nicely healed. " },
  });
  await expectNoAxeFaults();
  fireEvent.click(share());
  await screen.findByText(/^Shared with Anna Sample\.$/);
  expect(saves).toHaveLength(1);
  const [item] = saves[0]?.Items ?? [];
  expect(item).toMatchObject({ Do: "Share", Caption: "Nicely healed." });
  expect(row(/Smile, front.*Shared/)).toBeTruthy();

  press("Share with patient...");
  await screen.findByText(/Not opened yet/);
  expect(screen.getByText(/^Shared since/).textContent).toBe("Shared since 01/12/2027.");
  press("Stop sharing");
  await waitFor(() => expect(saves[1]?.Items[0]?.Do).toBe("Stop"));
  await waitFor(() => expect(row(/Smile, front/).textContent).not.toContain("Shared"));
  // What was shared earlier can still be looked up.
  press("Shared with patient");
  await screen.findByRole("heading", { name: "Earlier" });
  await screen.findByText(/01\/12\/2027 to 01\/12\/2027\. Not opened yet\./);
});

test("an image that was changed meanwhile isn't shared unseen", async () => {
  instead = [{ status: 409, code: "source_changed" }];
  await open();
  await choose(/Smile, front/);
  press("Share with patient...");
  const share = () => screen.getByRole("button", { name: "Share with Anna Sample" });
  await waitFor(() => expect(share().getAttribute("aria-disabled")).not.toBe("true"));
  const drawn = () => asked.filter(({ query }) => query.get("Drawn") === "Patient").length;
  const before = drawn();
  fireEvent.click(share());
  await screen.findByText(/Nothing was shared: an image was changed meanwhile/);
  await waitFor(() => expect(drawn()).toBeGreaterThan(before));
  expect(saves).toHaveLength(0);
});

test("two images of one's own choice become a before and after; a file can't be shared", async () => {
  await open();
  await choose(/Smile, front/, /Draft of a letter/);
  expect(screen.getByRole("button", { name: "Before and after" }).getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByRole("button", { name: "Share with patient..." }).getAttribute("aria-disabled")).toBe("true");
  await choose(/Smile, front/, /Lower jaw/);
  press("Before and after");
  await stage();
  expect(window.location.search).toMatch(/^\?compare=\d+(,|%2C)\d+$/);
  expect(asked.findLast(({ query }) => query.has("CompareDocNums"))).toBeTruthy();
  press("Share with Anna Sample");
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]?.Items[0]).toMatchObject({ Do: "Share", Comparison: { Title: "Your upper front tooth" } });
});

const slot = (name: RegExp) => screen.findByRole("option", { name });
const inMenu = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("menuitem", { name }));

test("one image out of a mount is shared by itself, and its slot says so", async () => {
  await open("/patients/912/images?mount=912");
  fireEvent.contextMenu(await slot(/^Slot 1,/));
  await inMenu("Share with patient...");
  const share = () => screen.getByRole("button", { name: "Share with Anna Sample" });
  await waitFor(() => expect(share().getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(share());
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]?.Items).toHaveLength(1);
  expect(saves[0]?.Items[0]).toMatchObject({ Do: "Share", DocNum: 912701 });
  await waitFor(async () => expect((await slot(/^Slot 1,/)).textContent).toContain("Shared"));
  expect((await slot(/^Slot 2,/)).textContent).not.toContain("Shared");
  press("Shared with patient");
  await screen.findByText("Image in a mount, #912701");
});

test("two slots of a mount become a before and after, and one comes back to the mount", async () => {
  await open("/patients/912/images?mount=912");
  fireEvent.contextMenu(await slot(/^Slot 1,/));
  await inMenu(/^Before and after with/);
  await expectNoAxeFaults();
  await inMenu(/^Slot 2,/);
  await stage();
  expect(window.location.search).toMatch(/compare=912701(,|%2C)912702/);
  expect(asked.findLast(({ query }) => query.has("CompareDocNums"))?.query.get("CompareDocNums")).toBe("912701,912702");
  press("Back");
  await slot(/^Slot 1,/);
  expect(window.location.search).toBe("?mount=912");
});

test("a mount offers nothing of it without the feature", async () => {
  features = [];
  await open("/patients/912/images?mount=912");
  fireEvent.contextMenu(await slot(/^Slot 1,/));
  await screen.findByRole("menuitem", { name: /^Move to slot/ });
  expect(screen.queryByRole("menuitem", { name: /^(Share with patient|Before and after)/ })).toBeNull();
});

test("another patient's answer never shows", async () => {
  const real = answers;
  answers = async (one) => {
    const made = await real(one);
    return (one as { query: URLSearchParams }).query.get("Parts") === "Shares" && made?.body
      ? { body: { ...made.body, PatNum: 913 } }
      : made;
  };
  await open();
  await screen.findByRole("navigation", { name: "Images of this patient" });
  await waitFor(() => expect(sharesAsked()).toHaveLength(1));
  expect(screen.queryByText(/Before and after/)).toBeNull();
});
