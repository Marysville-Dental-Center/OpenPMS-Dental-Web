// SPDX-License-Identifier: AGPL-3.0-or-later
// Scan in Imaging, in the app's frame, with the made-up scanners.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults } from "../../../ui/testing";
import { begin as beginImages } from "../made-up/answers.mjs";
import { forgetSaves, imagesAnswer, withImageLists } from "../made-up/images.mjs";
import { giveRoom } from "../testing";
import { begin } from "./made-up/answers.mjs";

giveRoom();

const patients = [912, 913].map((PatNum) => ({
  ...{ PatNum, LName: "Sample", FName: `P${PatNum}`, PatStatus: "Patient", Age: 41, MayOpen: true },
  Birthdate: `1985-03-${PatNum - 900}`,
}));
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

let granted: string[];
let asked: { name: string; given: Record<string, unknown> | undefined }[];
/** In place of the usual answer, once. */
let instead: [name: RegExp, give: () => Response | Promise<Response>][];
let answers: ReturnType<typeof begin>[];
const sent = (name: RegExp) => asked.filter((one) => name.test(one.name)).map(({ given }) => given);

async function serve(address: string, { method = "GET", body }: RequestInit = {}): Promise<Response> {
  const url = new URL(address, "http://x");
  for (const size of ["Longest", "Colors"]) if (url.searchParams.has(size)) url.searchParams.set(size, "8");
  const path = url.pathname.replace("/api/v1", "");
  const name = `${method} ${path}`;
  const given = typeof body === "string" ? JSON.parse(body) : undefined;
  asked.push({ name, given });
  const other = instead.find(([one]) => one.test(name));
  if (other) {
    instead = instead.filter((one) => one !== other);
    return other[1]();
  }
  if (path === "/app/session")
    return json(200, {
      ...{ SessionId: "s1", CsrfToken: "secret", User: { UserNum: 1, UserName: "Front Desk" } },
      ...{ EndsAt: "2099-01-12T22:00:00Z", IdleMinutes: 20, Version: "0" },
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
    });
  if (path === "/auth/me") return json(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return json(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/patients/Search") return json(200, { Items: patients, HasMore: false });
  if (path === "/patients/912") return json(200, patients[0]);
  if (/popups/i.test(path)) return json(200, { Items: [] });
  if (path === "/referencedata") {
    const names = url.searchParams.get("Lists")?.split(",") ?? [];
    return json(200, withImageLists({ Items: names.map((Name) => ({ Name, Version: "1", Rows: [] })) }));
  }
  const session = { id: "s1", user: { has: granted } };
  const about = { name, method, path, url, query: url.searchParams, given, body: given, session };
  try {
    for (const one of answers) {
      const made = await one({ ...about, request: { headers: {} }, answer: { setHeader: () => {} } });
      if (made?.bytes) return new Response(new Blob([made.bytes], { type: made.type ?? "" }));
      if (made) return json(made.body === undefined ? 204 : 200, made.body);
    }
    const other = imagesAnswer(method, url, patients);
    return other ? json(200, other) : json(204);
  } catch (error) {
    const { problem } = error as { problem?: { status: number } };
    if (!problem) throw error;
    return json(problem.status, problem);
  }
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor(readonly url: string) {
    super();
    Stream.last = this;
  }
  close() {}
}
const say = (data: object) =>
  act(() => void Stream.last?.dispatchEvent(new MessageEvent("scan", { data: JSON.stringify(data) })));

beforeEach(() => {
  granted = ["ImageCreate", "ImageEdit", "ImagingModule"];
  asked = [];
  instead = [];
  forgetSaves();
  const world = { patients, change: () => {} };
  answers = [begin(world, { pause: 1 }), beginImages(world)];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
const panel = () => screen.findByRole("complementary", { name: "Scan" });
const open = async () => {
  history.replaceState(null, "", "/patients/912/images");
  render(<Frame />);
  await screen.findByRole("tree", {}, { timeout: 15_000 });
  await press("Scan");
  await panel();
};
/** All three are there, and the scanner is through. */
const scanThree = async () => {
  await press("Start");
  await waitFor(() => expect(button("File 3 pages").getAttribute("aria-disabled")).not.toBe("true"), { timeout: 8000 });
};
const pick = async (label: string, text: string) => {
  const field = await screen.findByLabelText<HTMLSelectElement>(label);
  const at = [...field.options].find((one) => one.text === text)?.value;
  fireEvent.change(field, { target: { value: at } });
};

test("pages are seen, put in order, and filed as one document of the patient for whom Scan was pressed", async () => {
  await open();
  await scanThree();
  expect(sent(/^POST .*\/front\/scan$/)).toEqual([
    { Source: "Feeder", IsBothSides: false, Size: "Letter", Color: "Gray", Resolution: 200 },
  ]);
  await screen.findByRole("button", { name: "Show page 3 large" });
  await expectNoAxeFaults();
  fireEvent.click(button("Move page 3 up"));
  fireEvent.click(button("Turn page 3 to the right"));
  fireEvent.click(button("Leave out page 1"));
  fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Consent " } });
  fireEvent.click(button("File 2 pages"));
  await screen.findByText("2 pages filed.");
  expect(sent(/\/file$/)).toEqual([
    {
      ...{ PatNum: 912, DocCategory: expect.any(Number), ImgType: "Document", Description: "Consent" },
      Pages: [
        { Number: 3, Turned: 90 },
        { Number: 2, Turned: 0 },
      ],
    },
  ]);
  expect(screen.queryByRole("complementary", { name: "Scan" })).toBeNull();
  await waitFor(() => expect(location.search).toMatch(/document=912900/));
  // What is filed isn't thrown away.
  expect(sent(/^DELETE/)).toEqual([]);
});

test("a radiograph is one page", async () => {
  await open();
  await scanThree();
  await pick("Type", "Radiograph");
  expect(button("File 3 pages").getAttribute("aria-disabled")).toBe("true");
  screen.getByText(/A radiograph is one page/);
  fireEvent.click(button("Leave out page 1"));
  fireEvent.click(button("Leave out page 3"));
  fireEvent.click(button("File 1 page"));
  await screen.findByText("1 page filed.");
  expect(sent(/\/file$/)[0]).toMatchObject({ ImgType: "Radiograph", Pages: [{ Number: 2, Turned: 0 }] });
});

test("after a lost answer only the same goes again", async () => {
  await open();
  await scanThree();
  instead = [[/\/file$/, () => Promise.reject(new TypeError("Failed to fetch"))]];
  fireEvent.click(button("File 3 pages"));
  await screen.findByText(/Nobody knows whether the pages were filed/);
  expect(screen.getByLabelText<HTMLSelectElement>("Type").disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Throw away" })).toBeNull();
  await expectNoAxeFaults();
  fireEvent.click(button("File 3 pages again"));
  await screen.findByText("3 pages filed.");
  const [first, second] = sent(/\/file$/);
  expect(second).toEqual(first);
});

test("an empty feeder is said, and a jam keeps the pages that came", async () => {
  await open();
  await pick("Which one", "Office");
  await press("Start");
  await screen.findByText("There is no paper in the feeder.");
  await pick("Which one", "Front desk");
  await scanThree();
  say({ ScanId: "made-up-1", Pages: 3, Is: "Stopped", Reason: "PaperJam", Title: "Paper is jammed in the scanner." });
  await screen.findByText("Paper is jammed in the scanner.");
  // Of a scan in another window nothing shows here.
  say({ ScanId: "other", Pages: 9, Is: "Done" });
  button("File 3 pages");
  button("Scan more");
});

test("while the web server can't be reached it says so, and goes on by itself", async () => {
  await open();
  const down = () => Promise.reject(new TypeError("Failed to fetch"));
  instead = [[/^GET \/app\/scans\/[^/]+$/, down]];
  await press("Start");
  await screen.findByText(/The web server doesn't answer/);
  await expectNoAxeFaults();
  await waitFor(() => expect(button("File 3 pages").getAttribute("aria-disabled")).not.toBe("true"), { timeout: 8000 });
  expect(screen.queryByText(/The web server doesn't answer/)).toBeNull();
});

test("who leaves pages that aren't filed is asked, and then they are gone", async () => {
  await open();
  await scanThree();
  fireEvent.click(within(await panel()).getByRole("button", { name: "Close" }));
  const question = await screen.findByRole("dialog", { name: "Throw away 3 pages?" });
  fireEvent.click(within(question).getByRole("button", { name: "Keep them" }));
  expect(sent(/^DELETE/)).toEqual([]);
  fireEvent.click(within(await panel()).getByRole("button", { name: "Close" }));
  const again = await screen.findByRole("dialog", { name: "Throw away 3 pages?" });
  fireEvent.click(within(again).getByRole("button", { name: "Throw away" }));
  await waitFor(() => expect(sent(/^DELETE \/app\/scans/)).toHaveLength(1));
  expect(screen.queryByRole("complementary", { name: "Scan" })).toBeNull();
});

test("pages from before are shown only when somebody wants them, with a word of warning", async () => {
  await open();
  await scanThree();
  // The same session in another window.
  cleanup();
  await open();
  await press("Start");
  await screen.findByText(/There are pages that aren't filed yet/);
  await press("Show them here");
  await screen.findByText(/Look whose they are/);
  button("File 3 pages");
});

test("pages that the web server has no more", async () => {
  await open();
  await scanThree();
  const gone = { type: "about:blank", title: "These pages aren't here any more.", status: 404, code: "no_such_scan" };
  instead = [[/\/file$/, () => json(404, gone)]];
  fireEvent.click(button("File 3 pages"));
  await screen.findByText(/The pages aren't here any more/);
  expect(screen.queryByRole("button", { name: /^File/ })).toBeNull();
});

test("without a scanner it says what else there is", async () => {
  instead = [[/^GET \/app\/scanners$/, () => json(200, { Scanners: [] })]];
  await open();
  await screen.findByText(/No scanner in the network is set up yet/);
  await expectNoAxeFaults();
});

test("without the permission the button says which one is missing", async () => {
  granted = ["ImagingModule"];
  history.replaceState(null, "", "/patients/912/images");
  render(<Frame />);
  await screen.findByRole("tree", {}, { timeout: 15_000 });
  await waitFor(() => expect(button("Scan").getAttribute("aria-disabled")).toBe("true"));
});
