// SPDX-License-Identifier: AGPL-3.0-or-later
// The two places in the app's frame, with the made-up web server's images.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults } from "../../ui/testing";
import { imagesAnswer, type PretendFile, type PretendRefusal, withImageLists } from "./made-up/images.mjs";
import { giveRoom } from "./testing";

giveRoom();

const patients = [912, 913, 920].map((PatNum) => ({
  PatNum,
  LName: "Sample",
  FName: `P${PatNum}`,
  PatStatus: "Patient",
  Age: 41,
}));
/** What the server says to an address in place of the usual: a status and code, or a promise to wait for. */
const instead = new Map<string, { status: number; code: string } | Promise<void>>();
const asked: string[] = [];
/** How each full picture was asked for. */
const pictures: string[] = [];
/** What the person may do. */
let permissions: { PermType: string; DateLimit?: string }[] = [];
/** Documents that a colleague has deleted. */
const deleted = new Set<number>();

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit = {}) {
  const url = new URL(address, "http://localhost");
  asked.push(`${method} ${url.pathname}`);
  const given = new Headers(sent);
  const isOpening = !given.has("Openpms-Background");
  if (url.pathname.endsWith("/Full"))
    pictures.push(
      [url.pathname.split("/")[3], isOpening ? "opened" : "by itself", given.get("If-None-Match")].join(" "),
    );
  if (url.pathname === "/app/session")
    return json(200, {
      SessionId: "s1",
      CsrfToken: "secret",
      User: { UserNum: 1, UserName: "Front Desk" },
      EndsAt: "2027-01-12T22:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    });
  if (url.pathname === "/api/v1/patients/Search") {
    const wanted: number[] = JSON.parse(String(body ?? "{}")).PatNums ?? [];
    return json(200, { Items: patients.filter((one) => wanted.includes(one.PatNum)), HasMore: false });
  }
  if (url.pathname === "/api/v1/auth/me") return json(200, { Permissions: permissions });
  if (url.pathname === "/api/v1/capabilities") return json(200, { TimeZone: "America/Los_Angeles" });
  if (url.pathname === "/api/v1/referencedata") {
    const names = url.searchParams.get("Lists")?.split(",") ?? [];
    return json(200, withImageLists({ Items: names.map((Name) => ({ Name, Version: "1", Rows: [] })) }));
  }
  const other = instead.get(url.pathname);
  if (other instanceof Promise) await other;
  else if (other) return json(other.status, { type: "about:blank", title: "No", ...other });
  const answer = imagesAnswer(method, url, patients);
  if (answer === undefined) return json(204);
  if (answer === null) return json(404, { type: "about:blank", title: "Not there", status: 404, code: "not_found" });
  if ("refused" in answer) {
    const { refused, ...problem } = answer as PretendRefusal;
    return json(refused, { type: "about:blank", status: refused, ...problem });
  }
  if ("bytes" in answer) {
    const { bytes, type, headers } = answer as PretendFile;
    if (headers?.ETag && headers.ETag === given.get("If-None-Match")) return new Response(null, { status: 304 });
    return new Response(bytes, { headers: { "Content-Type": type, ...headers } });
  }
  if ("Images" in answer && Array.isArray(answer.Images))
    return json(200, { ...answer, Images: answer.Images.filter((row) => !deleted.has(row.DocNum)) });
  return json(200, answer);
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor(readonly url: string) {
    super();
    Stream.last = this;
  }
  close() {}
  say(name: string, data: unknown) {
    act(() => void this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) })));
  }
}

beforeEach(() => {
  instead.clear();
  deleted.clear();
  permissions = [{ PermType: "ImageExport" }];
  asked.length = 0;
  pictures.length = 0;
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  vi.unstubAllGlobals();
});

const start = (address: string) => {
  history.replaceState(null, "", address);
  render(<Frame />);
};
const bar = () => screen.getByRole("region", { name: "Patient" });
const tree = () => screen.findByRole("tree", {}, { timeout: 5000 });
const item = (name: RegExp) => within(screen.getByRole("tree")).getByRole("treeitem", { name });
const main = () => screen.getByRole("main");
/** Somebody selects another patient in another window of this browser. */
const selectElsewhere = async (PatNum: number) => {
  const other = new BroadcastChannel("openpms-patient");
  await act(async () => {
    other.postMessage({ PatNum });
    await new Promise((done) => setTimeout(done, 20));
  });
  other.close();
};

test("categories, what is in them, and one document with its note and signature", async () => {
  start("/patients/912/images");
  await tree();
  // Open is what this person has open in the Windows app. The category that is gone has its document in the first one.
  expect(item(/^Forms/).getAttribute("aria-expanded")).toBe("false");
  expect(item(/^X-rays/).getAttribute("aria-expanded")).toBe("true");
  expect(item(/^Insurance cards/).getAttribute("aria-expanded")).toBeNull();
  expect(item(/^Old scans \(hidden\)/)).toBeTruthy();
  await expectNoAxeFaults();

  fireEvent.click(item(/Bitewing right/));
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  expect((await screen.findByRole("textbox", { name: "Note" })).textContent).toContain("between 3 and 4");
  await within(main()).findByText(/Not shown here yet: 1 drawing, 1 finding of the image analysis\./);
  await waitFor(() => expect(location.search).toBe("?document=912001"));
  await expectNoAxeFaults();

  fireEvent.doubleClick(item(/^Letters/));
  fireEvent.click(item(/Referral letter/));
  await screen.findByText("Document or note has changed since it was signed");
  // Nothing of this page saves, and nothing on it says so.
  expect(asked.filter((one) => !one.startsWith("GET") && !one.includes("/patients/Search"))).toEqual([]);
});

test("the keys go through the list, and open and close", async () => {
  start("/patients/912/images?document=912001");
  const list = await tree();
  const now = () => document.getElementById(list.getAttribute("aria-activedescendant") ?? "")?.textContent;
  const press = (key: string) => fireEvent.keyDown(list, { key });
  await waitFor(() => expect(now()).toContain("Bitewing right"));
  press("ArrowLeft");
  expect(now()).toContain("X-rays");
  press("ArrowLeft");
  expect(item(/^X-rays/).getAttribute("aria-expanded")).toBe("false");
  press("ArrowUp");
  expect(now()).toContain("Forms");
  press("ArrowRight");
  press("ArrowRight");
  expect(now()).toMatch(/Consent|From a category/);
});

test("Back from the viewer comes to the image that was opened", async () => {
  start("/patients/912/images?document=912001");
  await tree();
  fireEvent.click(item(/Periapical/));
  fireEvent.doubleClick(item(/Periapical/));
  await screen.findByRole("heading", { level: 1, name: /^Periapical/ }, { timeout: 5000 });
  fireEvent.keyDown(document.body, { key: "Escape" });
  await screen.findByRole("heading", { level: 2, name: /^Periapical/ });
  expect(location.pathname + location.search).toBe("/patients/912/images?document=912002");
});

test("a held key reads only the image where it stops", async () => {
  start("/patients/920/images?document=920250");
  const list = await tree();
  await screen.findByRole("heading", { name: /^X-ray 250/ });
  asked.length = 0;
  for (let count = 0; count < 10; count++) fireEvent.keyDown(list, { key: "ArrowDown" });
  // Never the image before below the name that is chosen now.
  expect(screen.queryByRole("heading", { name: /^X-ray 250/ })).toBeNull();
  await screen.findByRole("heading", { level: 2, name: /^X-ray/ });
  expect(asked.filter((one) => one.endsWith("/View")).length).toBeLessThan(3);
});

test("when another patient is selected, everything of the one before goes at once", async () => {
  start("/patients/912/images?document=912001");
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  let answer = () => {};
  instead.set("/api/v1/imagesmodules/913", new Promise((done) => (answer = done)));
  await selectElsewhere(913);
  expect(location.pathname).toBe("/patients/913/images");
  expect(location.search).toBe("");
  expect(main().textContent).not.toMatch(/Bitewing|X-rays|between 3 and 4/);
  expect(main().querySelector("img, image, canvas")).toBeNull();
  answer();
  await tree();
  expect(asked.filter((one) => one.includes("912001")).length).toBe(
    asked.filter((one) => one.includes("912")).length - 1,
  );
});

test("a colleague deletes the image that shows: it goes, and the page says so", async () => {
  start("/patients/912/images?document=912001");
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  deleted.add(912001);
  Stream.last?.say("change", {
    EventNum: 1,
    Type: "document.deleted",
    PatNum: 912,
    ServerDateTime: "2027-01-12T10:00:00Z",
  });
  await screen.findByRole("heading", { name: "This image is not in the patient's list" });
  expect(screen.queryByText(/Bitewing right/)).toBeNull();
});

test("an image that isn't in the patient's list isn't even asked for", async () => {
  start("/patients/912/images?document=913001");
  await screen.findByRole("heading", { name: "This image is not in the patient's list" });
  expect(asked.some((one) => one.includes("913001"))).toBe(false);
});

test("without the right nothing shows", async () => {
  instead.set("/api/v1/imagesmodules/912", { status: 403, code: "patient_archived" });
  start("/patients/912/images?document=912001");
  await screen.findByRole("heading", { name: /This patient is archived/ });
  expect(asked.some((one) => one.includes("912001"))).toBe(false);
});

test("of 500 images only those near the view are made", async () => {
  start("/patients/920/images?document=920250");
  await tree();
  await waitFor(() => expect(within(screen.getByRole("tree")).getAllByRole("treeitem").length).toBeGreaterThan(5));
  expect(within(screen.getByRole("tree")).getAllByRole("treeitem").length).toBeLessThan(80);
  expect(within(screen.getByRole("listbox")).getAllByRole("option").length).toBeLessThan(20);
});

test("a mount opens its images by themselves, and the keys go through it", async () => {
  start("/images/912702");
  await screen.findByText("Image 2 of 16", {}, { timeout: 5000 });
  // The bar has the image's patient, and the opening is entered before anything of it shows.
  expect(bar().textContent).toContain("#912");
  expect(asked.indexOf("GET /api/v1/imagesmodules/912")).toBeGreaterThan(0);
  expect(asked.indexOf("GET /api/v1/imagesmodules/912")).toBeLessThan(asked.indexOf("GET /app/images/912702/Full"));
  expect(document.title).not.toMatch(/Sample/);
  fireEvent.keyDown(document.body, { key: "ArrowLeft" });
  await screen.findByText("Image 1 of 16");
  expect(location.pathname).toBe("/images/912701");
  fireEvent.keyDown(document.body, { key: "ArrowLeft" });
  await expectNoAxeFaults();
  expect(location.pathname).toBe("/images/912701");
});

test("the viewer shows nothing of an image whose opening can't be entered", async () => {
  instead.set("/api/v1/imagesmodules/912", { status: 503, code: "log_unavailable" });
  start("/images/912001");
  await screen.findByRole("button", { name: "Retry" }, { timeout: 5000 });
  expect(main().textContent).not.toContain("Bitewing");
  expect(asked.some((one) => one.startsWith("GET /app/images"))).toBe(false);
}, 15_000);

test("the viewer's image goes when somebody selects another patient", async () => {
  start("/patients/912/images?document=912001");
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  fireEvent.click(screen.getByRole("button", { name: "Open large" }));
  await screen.findByRole("heading", { level: 1, name: "Bitewing right" }, { timeout: 5000 });
  await selectElsewhere(913);
  expect(main().textContent).not.toContain("Bitewing");
  expect(main().querySelector("image, canvas")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Show the image/ }));
  await screen.findByRole("heading", { level: 1, name: "Bitewing right" });
  expect(bar().textContent).toContain("#912");
});

test("a window that begins with an image stays on its patient", async () => {
  start("/images/912001");
  await screen.findByRole("heading", { level: 1, name: "Bitewing right" }, { timeout: 5000 });
  await selectElsewhere(913);
  expect(bar().textContent).toContain("#912");
  expect(bar().textContent).toContain("Stays on this patient");
  expect(screen.getByRole("heading", { level: 1, name: "Bitewing right" })).toBeTruthy();
});

test("a photo shows with the look of its record, and a file that is no picture says so", async () => {
  start("/images/912003");
  await screen.findByRole("application", { name: /^Smile, front/ }, { timeout: 5000 });
  expect(screen.queryByText("Loading full image")).toBeNull();
  await expectNoAxeFaults();
  expect(asked.filter((one) => one.startsWith("GET /app/images/912003/"))).toContain("GET /app/images/912003/Full");
  // The file itself would be without brightness, contrast and filters, and turned twice.
  expect(asked.some((one) => one.endsWith("/documents/912003/File"))).toBe(false);
  cleanup();
  start("/images/912011");
  await screen.findByRole("heading", { name: "This image can't be shown here" }, { timeout: 5000 });
});

test("each opening asks the server anew, and an image that is still in memory shows only if it agrees", async () => {
  start("/patients/912/images?document=912001");
  await tree();
  const viewer = (name: RegExp) => screen.findByRole("application", { name });
  await viewer(/^Bitewing right/);
  fireEvent.click(item(/Periapical/));
  await viewer(/^Periapical/);
  fireEvent.click(item(/Bitewing right/));
  await viewer(/^Bitewing right/);
  expect(pictures).toEqual(["912001 opened ", "912002 opened ", '912001 opened "f912001"']);
  // Meanwhile the right is taken away.
  instead.set("/app/images/912002/Full", { status: 403, code: "forbidden" });
  fireEvent.click(item(/Periapical/));
  await screen.findByRole("heading", { name: "The image can't be shown" });
  expect(pictures.at(-1)).toBe('912002 opened "f912002"');
  expect(screen.queryByRole("application")).toBeNull();
});

test("the next image of a mount is fetched ahead, then the one before, and neither a second time", async () => {
  start("/images/912705");
  await screen.findByText("Image 5 of 16", {}, { timeout: 5000 });
  const first = ["912705 opened ", "912706 by itself ", "912704 by itself "];
  await waitFor(() => expect(pictures).toEqual(first));
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  await screen.findByText("Image 6 of 16");
  // Somebody has opened it now, so the server hears of it, and only says that the picture is the right one.
  await waitFor(() => expect(pictures.slice(3).sort()).toEqual(['912706 opened "f912706"', "912707 by itself "]));
  await screen.findByRole("application", { name: /^Full mouth 6/ });

  // At the end there is none after it, and one that lies beside the mount has no neighbors.
  cleanup();
  pictures.length = 0;
  start("/images/912716");
  await waitFor(() => expect(pictures).toEqual(["912716 opened ", "912715 by itself "]), { timeout: 5000 });
  cleanup();
  pictures.length = 0;
  start("/images/912717");
  await screen.findByText("Beside the mount", {}, { timeout: 5000 });
  await waitFor(() => expect(pictures).toEqual(["912717 opened "]));
});

const more = async () =>
  fireEvent.click(await screen.findByRole("button", { name: "More for this image" }, { timeout: 5000 }));
const download = () => screen.getByRole("menuitem", { name: /^Download/ });

test("a download stands in the log before the file is given out, and without that nothing is", async () => {
  const given: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    given.push(this.download);
  });
  const since = () => asked.splice(0).filter((one) => /audit|File$/.test(one));
  start("/images/912003");
  await more();
  instead.set("/api/v1/audit/trail/Lines", { status: 503, code: "audit_unavailable" });
  fireEvent.click(download());
  await screen.findByText(/couldn't be entered in the log/);
  expect([since(), given]).toEqual([["POST /api/v1/audit/trail/Lines"], []]);

  instead.clear();
  await more();
  fireEvent.click(download());
  await waitFor(() => expect(given).toEqual(["Invented912003.jpg"]));
  expect(since()).toEqual(["POST /api/v1/audit/trail/Lines", "GET /api/v1/documents/912003/File"]);
  await screen.findByText(/^Downloaded as it is stored/);
  await expectNoAxeFaults();
  vi.restoreAllMocks();
});

test("who may not export an image of that day can't download it, and hears why", async () => {
  permissions = [{ PermType: "ImageExport", DateLimit: "2026-12-31" }];
  start("/patients/912/images?document=912001");
  await more();
  await screen.findByText(/"Image Export" reaches only to what is dated after 12\/31\/2026/);
  expect(download().getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(download());
  expect(asked.some((one) => one.startsWith("POST /api/v1/audit"))).toBe(false);
});

test("the patient is opened once by the list, once by the viewer, and not by each step in a mount", async () => {
  const openings = () => asked.filter((one) => one.includes("/imagesmodules/")).length;
  start("/patients/912/images?document=912001");
  await tree();
  expect(openings()).toBe(1);
  fireEvent.click(await screen.findByRole("button", { name: "Open large" }));
  await screen.findByRole("heading", { level: 1, name: "Bitewing right" }, { timeout: 5000 });
  await waitFor(() => expect(openings()).toBe(2));
  cleanup();
  asked.length = 0;
  start("/images/912705");
  await screen.findByText("Image 5 of 16", {}, { timeout: 5000 });
  for (const number of [6, 7]) {
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await screen.findByRole("application", { name: new RegExp(`^Full mouth ${number}`) });
  }
  expect(openings()).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "The whole mount" }));
  await tree();
  await waitFor(() => expect(openings()).toBe(2));
});
