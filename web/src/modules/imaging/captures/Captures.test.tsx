// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame, with the made-up images that wait.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Capture } from "../../../api/captures";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { begin, waiting } from "./made-up/answers.mjs";

giveSizes();

const person = (PatNum: number, LName: string, FName: string, Birthdate: string) => ({
  PatNum,
  LName,
  FName,
  Birthdate,
  Age: 40,
  PatStatus: "Patient",
  MayOpen: true,
});
const people = [
  person(911, "Demo", "Jay", "1977-08-22"),
  person(912, "Demo", "Ines", "1979-03-14"),
  person(1204, "Model", "Eva", "1997-06-02"),
  person(105, "Pattern", "Dan", "1953-05-20"),
  person(287, "Sample", "Ines", "1990-01-02"),
];
const lists: Record<string, unknown[]> = {
  Defs: [
    { DefNum: 102, Category: "ImageCats", ItemOrder: 0, ItemName: "X-rays", ItemValue: "X", IsHidden: false },
    { DefNum: 104, Category: "ImageCats", ItemOrder: 1, ItemName: "Old scans", ItemValue: "", IsHidden: true },
  ],
  Providers: [{ ProvNum: 21, Abbr: "EXAM", FName: "Uma", LName: "Example", IsHidden: false }],
  Userods: [{ UserNum: 1, UserName: "Fran Dummy" }],
};

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2099-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

let granted: string[];
let answers: ReturnType<typeof begin>;
/** In place of the usual answer, once for each, by "POST Assign". A refusal, a lost answer, or one that waits. */
let instead: [name: string, give: () => Response | Promise<Response>][];
let asked: { name: string; body: Record<string, unknown> | undefined; background: string | null }[];
const sent = () => asked.filter(({ name }) => /POST .*(Assign|Reassign|Discard)$/.test(name));

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const no =
  (status: number, code: string, more = {}) =>
  () =>
    json(status, { type: "about:blank", title: "Made up", status, code, ...more });
const lost = () => Promise.reject(new TypeError("Failed to fetch"));

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}): Promise<Response> {
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  const given = typeof body === "string" ? JSON.parse(body) : undefined;
  asked.push({ name: `${method} ${path}`, body: given, background: new Headers(headers).get("Openpms-Background") });
  const at = instead.findIndex(
    ([name]) => `${method} ${path}`.startsWith(name.split(" ")[0] ?? "") && path.endsWith(name.split(" ")[1] ?? ""),
  );
  if (at >= 0) return (instead.splice(at, 1)[0]?.[1] ?? lost)();
  if (path === "/app/session") return json(200, session);
  // Drawing them takes long, and nobody looks here.
  if (path.endsWith("/Small")) return new Response(new Blob(["x"], { type: "image/png" }));
  if (path === "/auth/me") return json(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return json(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/patients/Search") {
    const { PatNums, LName = "" } = given;
    const Items = people.filter((one) => (PatNums ? PatNums.includes(one.PatNum) : one.LName.startsWith(LName)));
    return json(200, { Items, HasMore: false, ServerDateTime: new Date().toISOString() });
  }
  if (path === "/referencedata") {
    const Items = (url.searchParams.get("Lists") ?? "")
      .split(",")
      .map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] }));
    return json(200, { Items, ServerDateTime: new Date().toISOString() });
  }
  if (path === "/mounts/911/View") return json(200, { Mount: { MountNum: 911, Description: "Bitewings, 4" } });
  try {
    const made = answers({ name: `${method} ${path}`, method, path, url, given, session: { user: { has: granted } } });
    if (!made) return no(404, "not_found")();
    return json(made.body === undefined ? 204 : 200, made.body);
  } catch (error) {
    const { problem } = error as { problem: { status: number } };
    return json(problem.status, problem);
  }
}

beforeEach(() => {
  granted = ["ImageCreate", "ImageEdit", "ImageDelete", "ImagingModule"];
  answers = begin();
  instead = [];
  asked = [];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const open = () => {
  history.replaceState(null, "", "/images/unassigned");
  render(<Frame />);
};
const grid = () => screen.findByRole("grid", { name: "Unassigned Captures" });
const card = () => screen.getByRole("region", { name: "Chosen image" });
/** By its place in the list: 1 is the oldest. */
const choose = async (number: number) => {
  const row = (await grid()).querySelectorAll("[data-row]")[number - 1] as HTMLElement;
  fireEvent.pointerDown(row, { pointerType: "mouse", button: 0 });
};
const button = (name: string | RegExp, within_: HTMLElement = document.body) =>
  within(within_).getByRole("button", { name });
const isOff = (element: HTMLElement) =>
  element.getAttribute("aria-disabled") === "true" || element.hasAttribute("disabled");
const isOn = async (name: string | RegExp) => waitFor(() => expect(isOff(button(name))).toBe(false));
const panel = (name: string) => screen.findByRole("complementary", { name });

test("the list says whose, when, where and why; the page gives no name away", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  open();
  const list = await grid();
  await within(list).findByText("Model, Eva");
  expect(within(list).getAllByText("ROOM-2").length).toBeGreaterThan(0);
  within(list).getByText("One more than asked for");
  within(list).getByText("9 days");
  within(list).getByText("Nobody knows whose it is");
  screen.getByText("ROOM-3 isn't connected:");
  screen.getByText("8 images wait");
  await waitFor(() => expect(within(card()).getByRole("img", { name: "The X-ray that waits" })).toBeTruthy());
  await waitFor(() => expect(list.querySelector("img")).toBeTruthy());
  // Dragged to the desktop one would leave without the permission that Export needs.
  const pictures = [...document.querySelectorAll("img")];
  expect(new Set(pictures.map((one) => one.getAttribute("draggable")))).toEqual(new Set(["false"]));
  await expectNoAxeFaults();
  for (const place of [document.title, location.href, JSON.stringify({ ...localStorage, ...sessionStorage })])
    expect(place).not.toMatch(/Model|Eva|1204/);
});

test("one click assigns, and no other image comes under the hand", async () => {
  open();
  await choose(5);
  within(card()).getByText("Born 03/14/1979 · 40 years · #912");
  await within(card()).findByText('Beside the mount "Bitewings, 4", not in a slot: slot 1 has an image by now.');
  await isOn("Assign to Demo, Ines");
  fireEvent.click(button("Assign to Demo, Ines"));
  fireEvent.click(button("Assign to Demo, Ines"));
  await screen.findByText("The image is in the chart of Demo, Ines.");
  expect(sent().map(({ body }) => body)).toEqual([{ To: "Beside" }]);
  await screen.findByText("Choose an image to see it and to decide about it.");
  expect(screen.queryByRole("button", { name: /^Assign/ })).toBeNull();
  screen.getByText("7 images wait");
});

test("nobody decides before the picture is there", async () => {
  let show: (answer: Response) => void = () => {};
  instead = [["GET Small", () => new Promise((done) => (show = done))]];
  open();
  await waitFor(() => expect(asked.some(({ name }) => name.endsWith("/Plan"))).toBe(true));
  await within(await grid()).findByText("Model, Eva");
  await act(async () => {});
  for (const name of [/^Assign/, "Reassign...", "Discard..."]) expect(isOff(button(name))).toBe(true);
  await act(async () => show(new Response(new Blob(["x"]))));
  await isOn("Reassign...");
  await isOn("Discard...");
});

test("a picture that doesn't come keeps from deciding, and can be asked for again", async () => {
  instead = [["GET Small", no(404, "no_capture")]];
  open();
  await grid();
  within(await screen.findByRole("alert")).getByText(/isn't waiting any more/);
  expect(isOff(button("Discard..."))).toBe(true);
  fireEvent.click(button("Retry"));
  await isOn("Discard...");
});

test("an incomplete image is filed only when somebody says that it is wanted so", async () => {
  open();
  await choose(4);
  within(card()).getByText("The image is incomplete: 210 rows are missing.");
  await within(card()).findByText(/It is still empty/);
  expect(isOff(button("Assign to Demo, Ines"))).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "It is wanted as it is" }));
  await isOn("Assign to Demo, Ines");
  fireEvent.click(button("Assign to Demo, Ines"));
  await screen.findByText("The image is in the chart of Demo, Ines.");
  expect(sent()[0]?.body).toEqual({ To: "Slot", AsItIs: true });
});

test("without its mount it needs a category, and hidden ones aren't offered", async () => {
  open();
  const field = await screen.findByRole("combobox", { name: /Category/ });
  expect(within(field).queryByText("Old scans")).toBeNull();
  await isOn("Reassign...");
  expect(isOff(button("Assign to Model, Eva"))).toBe(true);
  fireEvent.change(field, { target: { value: "102" } });
  await isOn("Assign to Model, Eva");
  fireEvent.click(button("Assign to Model, Eva"));
  await screen.findByText("The image is in the chart of Model, Eva.");
  expect(sent()[0]?.body).toEqual({ To: "Single", DocCategory: 102 });
});

test("when its place has changed it is shown first, and the next click is for that one", async () => {
  const Plan = { To: "Beside", Why: "SlotTaken", PatNum: 911, MountNum: 911, MountItemNum: 12, DocCategory: 102 };
  instead = [["POST Assign", no(409, "plan_changed", { Plan })]];
  open();
  await choose(6);
  await within(card()).findByText(/It is still empty/);
  await isOn("Assign to Demo, Jay");
  fireEvent.click(button("Assign to Demo, Jay"));
  await screen.findByText(/It goes to another place now/);
  within(card()).getByText(/slot 2 has an image by now/);
  expect(sent().map(({ body }) => body)).toEqual([{ To: "Slot" }]);
});

test("for one that was handed over again nobody is named, and nobody asks where it would go", async () => {
  open();
  await choose(8);
  within(card()).getByText("Nobody knows whose it is");
  expect(within(card()).queryByText(/Demo/)).toBeNull();
  await isOn("Reassign...");
  expect(isOff(button("Assign"))).toBe(true);
  const { Image } = waiting()[7] as Capture;
  expect(asked.some(({ name }) => name === `GET /app/captures/${Image}/Plan`)).toBe(false);
});

test("after a lost answer only the same can be sent again", async () => {
  instead = [["POST Assign", lost]];
  open();
  await choose(5);
  await isOn("Assign to Demo, Ines");
  fireEvent.click(button("Assign to Demo, Ines"));
  await within(card()).findByText(/No sure answer came to "Assign"/);
  expect(isOff(button("Reassign..."))).toBe(true);
  expect(isOff(button("Discard..."))).toBe(true);
  await expectNoAxeFaults();
  await isOn("Assign to Demo, Ines");
  fireEvent.click(button("Assign to Demo, Ines"));
  await screen.findByText("The image is in the chart of Demo, Ines.");
  expect(sent()).toHaveLength(2);
});

test("a lost answer for an image that waits no more says where to look", async () => {
  const { Image } = waiting()[4] as Capture;
  // It was done, only the answer didn't come.
  instead = [
    [
      "POST Assign",
      () => {
        answers({
          name: `POST /app/captures/${Image}/Assign`,
          method: "POST",
          path: `/app/captures/${Image}/Assign`,
          given: { To: "Beside" },
          session: { user: { has: granted } },
        });
        return lost();
      },
    ],
  ];
  open();
  await choose(5);
  await isOn("Assign to Demo, Ines");
  fireEvent.click(button("Assign to Demo, Ines"));
  await screen.findByText(/It waits no more, so it was most likely filed.*chart of Demo, Ines \(#912\)/);
  expect(screen.getByRole("link", { name: "Open the patient's images" }).getAttribute("href")).toBe(
    "/patients/912/images",
  );
  fireEvent.click(button("Close this message"));
  expect(screen.queryByText(/It waits no more/)).toBeNull();
});

test("another patient is found by hand, both stand there with their birth dates, and a reason is needed", async () => {
  open();
  await choose(5);
  await isOn("Reassign...");
  fireEvent.click(button("Reassign..."));
  const form = await panel("Reassign");
  await expectNoAxeFaults();
  within(form).getByText("Born 03/14/1979 · 40 years · #912");
  const field = within(form).getByRole("combobox", { name: /^Reassign to/ });
  expect(field.textContent?.trim()).toBe("");
  fireEvent.click(field);
  fireEvent.change(await screen.findByRole("combobox", { name: /^Search Reassign to/ }), {
    target: { value: "sample" },
  });
  fireEvent.click(await screen.findByRole("option", { name: /Sample, Ines/ }));
  within(form).getByText("Born 01/02/1990 · 40 years · #287");
  // A chosen patient is enough for Cancel to ask.
  fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  fireEvent.click(button("Stay"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.change(within(form).getByRole("combobox", { name: /Category/ }), { target: { value: "102" } });
  expect(isOff(button("Reassign to Sample, Ines"))).toBe(true);
  fireEvent.change(within(form).getByRole("textbox", { name: /Reason/ }), {
    target: { value: " The wrong one was open. " },
  });
  await isOn("Reassign to Sample, Ines");
  fireEvent.click(button("Reassign to Sample, Ines"));
  await screen.findByText("The image is in the chart of Sample, Ines.");
  expect(sent()[0]?.body).toEqual({ PatNum: 287, Reason: "The wrong one was open.", DocCategory: 102, ProvNum: 21 });
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Reassign" })).toBeNull());
});

test("one that is in another chart already: it says in whose", async () => {
  instead = [["POST Assign", no(409, "filed_elsewhere", { PatNum: 287, DocNum: 77 })]];
  open();
  await choose(5);
  await isOn("Assign to Demo, Ines");
  fireEvent.click(button("Assign to Demo, Ines"));
  await screen.findByText(/is in the chart of Sample, Ines \(#287\) already/);
  expect(screen.getByRole("link", { name: "Open it there" }).getAttribute("href")).toBe(
    "/patients/287/images?document=77",
  );
});

test("an incomplete image went into its slot, and the chart lacks the words: it says so", async () => {
  instead = [["POST Assign", () => json(200, { DocNum: 5, PatNum: 912, LacksWord: true })]];
  open();
  await choose(5);
  await isOn("Assign to Demo, Ines");
  fireEvent.click(button("Assign to Demo, Ines"));
  await screen.findByText(
    /^The image is in the chart of Demo, Ines\. It is incomplete\. .*type "Incomplete image" there/,
  );
});

test("a merged patient: it says who was kept", async () => {
  instead = [["POST Assign", () => json(200, { DocNum: 5, PatNum: 105 })]];
  open();
  await choose(5);
  await isOn("Assign to Demo, Ines");
  fireEvent.click(button("Assign to Demo, Ines"));
  await screen.findByText(
    "Demo, Ines was merged into another chart. The image is in the chart of Pattern, Dan (#105).",
  );
});

test("discarding takes a panel of its own and a reason", async () => {
  open();
  await choose(5);
  await isOn("Discard...");
  fireEvent.click(button("Discard..."));
  const form = await panel("Discard this image?");
  await expectNoAxeFaults();
  expect(sent()).toHaveLength(0);
  within(form).getByText(/another exposure for the patient/);
  within(form).getByRole("img", { name: "The X-ray that waits" });
  expect(isOff(button("Discard for good"))).toBe(true);
  const field = within(form).getByRole("textbox", { name: /Reason/ });
  fireEvent.change(field, { target: { value: "x".repeat(601) } });
  expect(isOff(button("Discard for good"))).toBe(true);
  fireEvent.change(field, { target: { value: "The cover was on the sensor." } });
  fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  fireEvent.click(button("Stay"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(button("Discard for good"));
  await screen.findByText("The image is discarded. The reason stands in the audit trail.");
  expect(sent()[0]?.body).toEqual({ Reason: "The cover was on the sensor." });
});

test("each way needs its own right, and says which", async () => {
  granted = ["ImageEdit"];
  open();
  await choose(5);
  await isOn("Reassign...");
  expect(isOff(button(/^Assign/))).toBe(true);
  expect(isOff(button("Discard..."))).toBe(true);
  expect(asked.some(({ name }) => name.endsWith("/Plan"))).toBe(false);
});

test("without any of the rights nothing is asked for", async () => {
  granted = ["ImagingModule"];
  open();
  await screen.findByText(/Not shown to you/);
  expect(asked.some(({ name }) => name.includes("/app/captures"))).toBe(false);
});

test("a web server without the helper: no fault, but words", async () => {
  instead = [["GET /app/captures", no(404, "operation_not_allowed")]];
  open();
  await screen.findByRole("heading", { name: "No sensor computers are set up here" });
  expect(screen.queryByRole("alert")).toBeNull();
  await expectNoAxeFaults();
});

test("nothing waits", async () => {
  instead = [["GET /app/captures", () => json(200, { Captures: [], Away: [] })]];
  open();
  await screen.findByRole("heading", { name: "No image waits" });
});

test("only the images of one computer", async () => {
  open();
  await grid();
  fireEvent.click(button("All computers"));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "ROOM-4" }));
  await waitFor(async () => expect((await grid()).querySelectorAll("[data-row]")).toHaveLength(3));
});

test("on a small screen why it waits stands on the card, and what is wrong with it in the list", async () => {
  open();
  const list = await grid();
  within(list).getByText("Mount, slot 3 · 9 days");
  within(list).getByText("Mount, slot 2 · Incomplete");
  expect(within(list).queryByText("One more than asked for")).toBeNull();
  await choose(3);
  within(card()).getByText("One more than asked for");
});
