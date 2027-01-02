// SPDX-License-Identifier: AGPL-3.0-or-later
// The two places in the app's frame, with the made-up web server's images.
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { levelsOfWindow } from "../../ui/image-viewer/window";
import { expectNoAxeFaults } from "../../ui/testing";
import { AT_FIRST } from "./changes/layers";
import { begin } from "./made-up/answers.mjs";
import {
  forgetSaves,
  imagesAnswer,
  lists as madeUpLists,
  type PretendFile,
  type PretendRefusal,
  withImageLists,
} from "./made-up/images.mjs";
import { remember } from "./remembered";
import { giveRoom } from "./testing";
import { madeUpFolder } from "./watching/testing";

giveRoom();
// There is no WebGL here, and an X-ray that can't show isn't turned either.
vi.mock("../../ui/image-viewer/renderer", async (original) => ({
  ...(await original<object>()),
  createRenderer: () => ({ setImage: () => {}, draw: () => {}, dispose: () => {} }),
}));
/** What was drawn on the sheets that leave the program, and of which kind their files are. There is no canvas here. */
const { drawn, files } = vi.hoisted(() => ({ drawn: [] as unknown[][], files: [] as string[] }));
vi.mock("./out/canvas", () => ({
  isSamePicture: async (one: Blob, other: Blob) => (await one.text()) === (await other.text()),
  readPicture: async () => ({ width: 8, height: 8, close: () => {} }),
  newSheet: (width: number, height: number) => {
    const does =
      (name: string) =>
      (...given: unknown[]) => {
        drawn.push([name, ...given.filter((one) => typeof one !== "object")]);
        return { width: 10 };
      };
    const pen = new Proxy({}, { get: (_, name) => does(String(name)), set: () => true });
    drawn.push(["sheet", width, height]);
    const toFile = async (type: string) => {
      files.push(type);
      return new Blob([type], { type });
    };
    return { pen, width, height, toFile };
  },
}));

const patients = [912, 913, 920].map((PatNum) => ({
  PatNum,
  LName: "Sample",
  FName: `P${PatNum}`,
  PatStatus: "Patient",
  Age: 41,
  Birthdate: `1985-03-${PatNum - 900}`,
  MayOpen: true,
}));
/** Of each file that was given, also of one that was refused. */
const fileKeys: string[] = [];
/** What the server says to an address in place of the usual: a status and code, or a promise to wait for. */
const instead = new Map<
  string,
  { status: number; code: string; detail?: string; references?: object[] } | Promise<void>
>();
const asked: string[] = [];
/** How each full picture was asked for. */
const pictures: string[] = [];
/** What the person may do. */
let permissions: { PermType: string; DateLimit?: string }[] = [];
/** Documents that a colleague has deleted. */
const deleted = new Set<number>();

/** The tasks that are found, and what was searched for. */
const taskSearch: { Items: unknown[]; asked: unknown } = { Items: [], asked: null };

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** What was saved, in the order it came. */
const saves: { what: string; body: Record<string, unknown> }[] = [];
/** What was kept for the person. */
const settings: unknown[] = [];
/** What the page gives by itself and nobody has asked for: it may come at any time. */
const byItself: { what: string; body: Record<string, unknown> }[] = [];
const isByItself = (name: string) => /\/documents\/Adopt$|\/Prepare$|\/Thumbnail$|\/userodprefs\/Set$/.test(name);
const answers = begin({ patients, change: () => {} });
/** The urgent note of 912. */
let urgentNote: string | undefined;

/** Saves, and what only they need, as the made-up web server answers them. */
async function saveAnswer(method: string, url: URL, text: string, sent: Headers): Promise<Response | undefined> {
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  if (
    method === "GET" &&
    !/imageadjustpresets|mountdefs|mounts.\d+.Whole|practicefiles|taskattachments|documentpairs|documents.Store|imagedraws/.test(
      name,
    )
  )
    return undefined;
  const given = JSON.parse(text);
  const headers = new Headers({ "Content-Type": "application/json" });
  const session = { user: { has: permissions.map(({ PermType }) => PermType) } };
  const request = { headers: { "if-match": sent.get("If-Match") } };
  const answer = { setHeader: (name: string, value: string) => headers.set(name, value) };
  try {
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
    // What is open and how wide the list is goes a little later by itself, perhaps in the next test.
    if (name === "POST /userodprefs/Set") settings.push(given.Items);
    else if (isByItself(name)) byItself.push({ what: name, body: given });
    else if (made && method !== "GET") saves.push({ what: name, body: given });
    if (made?.bytes) return new Response(made.bytes, { headers: { "Content-Type": made.type ?? "" } });
    return made && new Response(JSON.stringify(made.body ?? {}), { headers });
  } catch (error) {
    const { problem } = error as { problem: { status: number } };
    return json(problem.status, problem);
  }
}

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit = {}) {
  const url = new URL(address, "http://localhost");
  // Nobody looks at the pictures here, and large ones take long to make.
  for (const size of ["Longest", "Colors"]) if (url.searchParams.has(size)) url.searchParams.set(size, "8");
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
    // Who types finds them all.
    const wanted: number[] | undefined = JSON.parse(String(body ?? "{}")).PatNums;
    return json(200, { Items: patients.filter((one) => wanted?.includes(one.PatNum) ?? true), HasMore: false });
  }
  if (url.pathname === "/api/v1/auth/me") return json(200, { Permissions: permissions });
  if (url.pathname === "/api/v1/capabilities") return json(200, { TimeZone: "America/Los_Angeles" });
  if (url.pathname === "/api/v1/referencedata") {
    const names = url.searchParams.get("Lists")?.split(",") ?? [];
    return json(200, withImageLists({ Items: names.map((Name) => ({ Name, Version: "1", Rows: [] })) }));
  }
  if (url.pathname === "/api/v1/patients/912")
    // The whole birth date is for the paper alone, and has to be asked for so.
    return json(200, {
      ...patients[0],
      ...(url.searchParams.get("ForPrint") !== "true" && { Birthdate: null }),
      ...(urgentNote !== undefined && { Premed: true, MedUrgNote: urgentNote }),
    });
  if (url.pathname === "/api/v1/tasks/Search") {
    taskSearch.asked = JSON.parse(String(body));
    return json(200, { Items: taskSearch.Items, HasMore: false });
  }
  if (/popups/i.test(url.pathname)) return json(200, { Items: [] });
  // Of a form with a file what stands beside the file.
  const sentText = body instanceof FormData ? await (body.get("Document") as Blob).text() : String(body ?? "{}");
  if (body instanceof FormData) fileKeys.push(JSON.parse(sentText).FileKey);
  const other = instead.get(url.pathname);
  if (other instanceof Promise) await other;
  else if (other) return json(other.status, { type: "about:blank", title: "No", ...other });
  const made = await saveAnswer(method, url, sentText, given);
  if (made) return made;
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
  // As after a new sign-in.
  remember({ layers: AT_FIRST, hasLayers: false, folder: null });
  instead.clear();
  urgentNote = undefined;
  fileKeys.length = 0;
  deleted.clear();
  permissions = [{ PermType: "ImageExport" }];
  asked.length = 0;
  pictures.length = 0;
  saves.length = 0;
  byItself.length = 0;
  forgetSaves();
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
/** The first test also waits until the page itself is loaded, which takes long on a busy computer. */
const tree = () => screen.findByRole("tree", {}, { timeout: 15_000 });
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
  await within(main()).findByText(/^Drawn on it: 1 line\. Found by the image analysis: 1 /);
  await waitFor(() => expect(location.search).toBe("?document=912001"));
  await expectNoAxeFaults();

  fireEvent.doubleClick(item(/^Letters/));
  fireEvent.click(item(/Referral letter/));
  await screen.findByText("Document or note has changed since it was signed");
  // Nothing of this page saves but what it does by itself, and nothing on it says so.
  expect(
    asked.filter((one) => !one.startsWith("GET") && !one.includes("/patients/Search") && !isByItself(one)),
  ).toEqual([]);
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
  await screen.findByRole("heading", { level: 1, name: /^Periapical/ });
  press("More for this image");
  for (const name of [/^Print/, /^Export/, /^Copy$|^Copy.*Ctrl/, /^Copy without/, /^Download/])
    expect(screen.getByRole("menuitem", { name })).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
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
  urgentNote = "Made-up alert of the one before";
  start("/patients/912/images?document=912001");
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  // All that the page reads for this one has been asked for: the picture, and for the header what is urgent.
  await waitFor(() => expect(asked).toContain("GET /app/images/912001/Full"));
  const header = () => screen.getByRole("region", { name: "Patient" }).textContent;
  await waitFor(() => expect(header()).toContain(urgentNote));
  asked.length = 0;
  let answer = () => {};
  instead.set("/api/v1/imagesmodules/913", new Promise((done) => (answer = done)));
  await selectElsewhere(913);
  expect(location.pathname).toBe("/patients/913/images");
  expect(location.search).toBe("");
  expect(main().textContent).not.toMatch(/Bitewing|X-rays|between 3 and 4/);
  expect(main().querySelector("img, image, canvas")).toBeNull();
  // An alert of somebody else would be believed.
  expect(header()).not.toMatch(/alert of the one before|Premedicate|#912/);
  answer();
  await tree();
  await waitFor(() => expect(asked).toContain("GET /api/v1/imagesmodules/913"));
  expect(header()).toContain("#913");
  expect(header()).not.toMatch(/alert of the one before|Premedicate/);
  // And nothing more is read of the one before.
  expect(asked.filter((one) => one.includes("912") && !isByItself(one))).toEqual([]);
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
  await screen.findByText("Image 2 of 16");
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

test("an image of a mount says it while what is drawn on the mount isn't read, also from a link", async () => {
  let answer = () => {};
  instead.set("/api/v1/mounts/912/View", new Promise<void>((done) => (answer = done)));
  start("/images/912702");
  await screen.findByText("Reading what is drawn on its mount");
  answer();
  await screen.findByText(/^Drawn on it: 1 line, the text "Watch this"\./);
  expect(screen.queryByText(/is drawn on its mount/)).toBeNull();
});

test("what is drawn on a mount can't be read: the image says so, and one can try again", async () => {
  instead.set("/api/v1/mounts/912/View", { status: 403, code: "forbidden" });
  start("/images/912702");
  await screen.findByText(/^What is drawn on its mount couldn't be read, so it doesn't show here\./);
  await expectNoAxeFaults();
  // Nothing leaves as if nothing were drawn.
  press("More for this image");
  expect((await entry(/^Print/)).getAttribute("aria-disabled")).toBe("true");
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  instead.clear();
  press("Try again");
  await screen.findByText(/^Drawn on it: 1 line, the text "Watch this"\./);
});

test("the viewer shows nothing of an image whose opening can't be entered", async () => {
  instead.set("/api/v1/imagesmodules/912", { status: 503, code: "log_unavailable" });
  start("/images/912001");
  await screen.findByRole("button", { name: "Retry" });
  expect(main().textContent).not.toContain("Bitewing");
  expect(asked.some((one) => one.startsWith("GET /app/images"))).toBe(false);
}, 15_000);

test("the viewer's image goes when somebody selects another patient", async () => {
  start("/patients/912/images?document=912001");
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  fireEvent.click(screen.getByRole("button", { name: "Open large" }));
  await screen.findByRole("heading", { level: 1, name: "Bitewing right" });
  await selectElsewhere(913);
  expect(main().textContent).not.toContain("Bitewing");
  expect(main().querySelector("image, canvas")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Show the image/ }));
  await screen.findByRole("heading", { level: 1, name: "Bitewing right" });
  expect(bar().textContent).toContain("#912");
});

test("a window that begins with an image stays on its patient", async () => {
  start("/images/912001");
  await screen.findByRole("heading", { level: 1, name: "Bitewing right" });
  await selectElsewhere(913);
  expect(bar().textContent).toContain("#912");
  expect(bar().textContent).toContain("Stays on this patient");
  expect(screen.getByRole("heading", { level: 1, name: "Bitewing right" })).toBeTruthy();
});

test("a photo shows with the look of its record, and a file that is no picture says so", async () => {
  start("/images/912003");
  await screen.findByRole("application", { name: /^Smile, front/ });
  expect(screen.queryByText("Loading full image")).toBeNull();
  await expectNoAxeFaults();
  expect(asked.filter((one) => one.startsWith("GET /app/images/912003/"))).toContain("GET /app/images/912003/Full");
  // The file itself would be without brightness, contrast and filters, and turned twice.
  expect(asked.some((one) => one.endsWith("/documents/912003/File"))).toBe(false);
  cleanup();
  start("/images/912011");
  await screen.findByRole("heading", { name: "This image can't be shown here" });
});

test("a picture in color comes at once, and not again while the server says that it is the same", async () => {
  const sizes: (string | null)[] = [];
  vi.stubGlobal("fetch", (address: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(address, "http://localhost");
    if (pathname === "/app/images/912003/Full") sizes.push(searchParams.get("Colors"));
    return serve(address, init);
  });
  start("/patients/912/images?document=912003");
  await tree();
  const photo = () => screen.findByRole("application", { name: /^Smile, front/ });
  await photo();
  expect(sizes).toEqual(["4096"]);
  expect(asked.filter((one) => one === "GET /app/images/912003/Small").length).toBeLessThan(2);
  press("Expand All");
  fireEvent.click(item(/Periapical/));
  await screen.findByRole("application", { name: /^Periapical/ });
  fireEvent.click(item(/Smile, front/));
  await photo();
  expect(pictures.filter((one) => one.startsWith("912003"))).toEqual([
    "912003 opened ",
    expect.stringMatching(/^912003 opened "s.+"$/),
  ]);
});

test("a picture in color has no gray tools and says why; a change of its look leaves the place one looks at", async () => {
  permissions = mayEdit;
  await enhance("/images/912003");
  const stage = screen.getByRole("application", { name: /^Smile, front/ });
  stage.setPointerCapture = () => {};
  press("Measure");
  expect(screen.getAllByText(/^Between two points one measures gray images\./).length).toBeGreaterThan(1);
  const right = (clientX: number) => ({ pointerId: 1, button: 2, clientX, clientY: 10 });
  fireEvent.pointerDown(stage, right(10));
  fireEvent.pointerMove(stage, right(90));
  fireEvent.pointerUp(stage, right(90));
  await screen.findByText(/^Dragging with the right button is for gray images\./);
  expect(saves).toEqual([]);
  await expectNoAxeFaults();

  const zoom = () => screen.getByText(/zoom \d+%/).textContent;
  press("Zoom in");
  const before = zoom();
  move("Gamma", 2);
  letGo("Gamma");
  await waitFor(() => expect(pictures.filter((one) => one.startsWith("912003"))).toHaveLength(2));
  expect(pictures.at(-1)).toMatch(/^912003 by itself "s.+"$/);
  expect(zoom()).toBe(`${before} · gamma 2.00`);
  expect(screen.getByRole("application", { name: /^Smile, front/ })).toBe(stage);
});

test("of a picture in color that is larger than what comes, the page says so and measures the real one", async () => {
  vi.stubGlobal("fetch", async (address: string, init?: RequestInit) => {
    const answer = await serve(address, init);
    if (address.startsWith("/app/images/912003/Full")) {
      answer.headers.set("Openpms-Image-Width", "6000");
      answer.headers.set("Openpms-Image-Height", "4000");
    }
    return answer;
  });
  start("/images/912003");
  await screen.findByText(
    "This photo is 6000 x 4000 points, and here it shows with at most 4096 on its longer side. The file itself is whole: Download gives it.",
  );
  expect(screen.getByText(/^6000 × 4000 · zoom/)).toBeTruthy();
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
  await screen.findByText("Image 5 of 16");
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
  await waitFor(() => expect(pictures).toEqual(["912716 opened ", "912715 by itself "]));
  cleanup();
  pictures.length = 0;
  start("/images/912717");
  await screen.findByText("Beside the mount");
  await waitFor(() => expect(pictures).toEqual(["912717 opened "]));
});

const more = async () => fireEvent.click(await screen.findByRole("button", { name: "More for this image" }));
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

/** What is given to the person, and what happened before it, in order. */
function watchLeaving() {
  const happened: string[] = [];
  drawn.length = 0;
  files.length = 0;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    happened.push(`file ${this.download}`);
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (address: string, init: RequestInit = {}) => {
      const answer = await serve(address, init);
      if (address.includes("/audit/trail/")) happened.push(JSON.stringify(JSON.parse(String(init.body))));
      return answer;
    }),
  );
  return happened;
}
const entry = (name: RegExp) => screen.findByRole("menuitem", { name });
const isRead = () => waitFor(() => expect(screen.queryByText(/isn't read yet/)).toBeNull());
const chooseRead = async (name: RegExp) => {
  await isRead();
  fireEvent.click(await entry(name));
};

test("Export: as it shows, by its stored name, and only once it stands in the log", async () => {
  const happened = watchLeaving();
  start("/patients/912/images?document=912002");
  await tree();
  await screen.findByRole("heading", { name: /^Periapical/ });
  press("More for this image");
  instead.set("/api/v1/audit/trail/Lines", { status: 503, code: "audit_unavailable" });
  await chooseRead(/^Export/);
  await screen.findByText(/^Not exported/);
  expect(happened.filter((one) => one.startsWith("file"))).toEqual([]);
  instead.clear();
  happened.length = 0;
  drawn.length = 0;
  press("More for this image");
  await chooseRead(/^Export/);
  await screen.findByText(/^Exported as it shows here/);
  expect(happened).toEqual(['{"Lines":[{"Kind":"ImageExported","DocNum":912002}]}', "file Invented912002.jpg"]);
  // Cropped and turned: the sheet has the crop's shape, and the picture doesn't lie straight on it.
  const [, ...crop] = drawn.find(([what]) => what === "sheet") ?? [];
  expect(crop).not.toEqual([8, 8]);
  const [, , b] = drawn.find(([what]) => what === "setTransform") ?? [];
  expect(b).not.toBe(0);
  // Each of its points, and what is drawn on it.
  fireEvent.click(item(/Bitewing right/));
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  drawn.length = 0;
  happened.length = 0;
  press("More for this image");
  await chooseRead(/^Export/);
  await waitFor(() => expect(happened).toHaveLength(2));
  expect(asked).toContain("GET /app/images/912001/Whole");
  expect(drawn.filter(([what]) => what === "stroke" || what === "fill")).toHaveLength(2);
  vi.restoreAllMocks();
});

test("Mount / Acquire leads to taking X-rays with the mount that is open, and Back to that mount", async () => {
  permissions = [...permissions, { PermType: "ImageCreate" }];
  start("/patients/912/images?document=912006");
  await tree();
  const acquire = () => screen.getByRole("button", { name: "Mount / Acquire" });
  await waitFor(() => expect(isOff(acquire())).toBe(false));
  fireEvent.click(acquire());
  await waitFor(() => expect(location.pathname + location.search).toBe("/patients/912/capture"));
  history.back();
  await tree();
  // At once, before the address has taken the choice.
  fireEvent.click(item(/Full mouth/));
  fireEvent.click(acquire());
  await waitFor(() => expect(location.pathname + location.search).toBe("/patients/912/capture?mount=912"));
  history.back();
  await waitFor(() => expect(location.pathname + location.search).toBe("/patients/912/images?mount=912"));
});

test("Mount / Acquire names the permission that it needs", async () => {
  start("/patients/912/images?mount=912");
  await tree();
  await waitFor(() => expect(isOff(screen.getByRole("button", { name: "Mount / Acquire" }))).toBe(true));
  expect(location.pathname).toBe("/patients/912/images");
});

test("Export of a mount and of one of its slots, each with its own line in the log", async () => {
  const happened = watchLeaving();
  start("/patients/912/images?mount=912");
  await tree();
  await screen.findByRole("option", { name: /^Slot 1,/ });
  fireEvent.contextMenu(item(/Full mouth/));
  await chooseRead(/^Export/);
  await screen.findByText(/^Exported as it shows here/, {}, { timeout: 10_000 });
  expect(happened[0]).toBe('{"Lines":[{"Kind":"ImageExported","MountNum":912}]}');
  expect(happened[1]).toMatch(/^file Full mouth.* 2026-\d\d-\d\d\.jpg$/);
  // A slot without an image has its number, as on the screen.
  expect(drawn.some(([what]) => what === "fillText")).toBe(true);
  expect(drawn.filter(([what]) => what === "clip").length).toBeGreaterThan(10);
  happened.length = 0;
  fireEvent.contextMenu(screen.getByRole("option", { name: /^Slot 1,/ }));
  await chooseRead(/^Export/);
  await waitFor(() => expect(happened.length).toBe(2));
  expect(happened[0]).toBe('{"Lines":[{"Kind":"ImageExported","DocNum":912701,"MountNum":912}]}');
  vi.restoreAllMocks();
});

test("Copy by Ctrl+C: its line in the log first, and never half of what the Windows app shows", async () => {
  const happened = watchLeaving();
  vi.stubGlobal(
    "ClipboardItem",
    class {
      constructor(readonly of: Record<string, Promise<Blob>>) {}
    },
  );
  const write = vi.fn(async ([one]: { of: Record<string, Promise<Blob>> }[]) => {
    happened.push(`copied ${(await one?.of["image/png"])?.type}`);
  });
  const clipboard = vi.spyOn(navigator, "clipboard", "get").mockReturnValue({ write } as unknown as Clipboard);
  expect(clipboard).toBeTruthy();
  const ctrlC = () =>
    act(() => void document.body.dispatchEvent(new Event("copy", { bubbles: true, cancelable: true })));
  start("/patients/912/images?document=912002");
  await tree();
  await screen.findByRole("heading", { name: /^Periapical/ });
  press("More for this image");
  await isRead();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  ctrlC();
  await screen.findByText(/^Copied/);
  expect(happened).toEqual(['{"Lines":[{"Kind":"ImageCopied","DocNum":912002}]}', "copied image/png"]);

  // This one has a line and a finding drawn on it, and they go along, unless one wants it without.
  happened.length = 0;
  fireEvent.click(item(/Bitewing right/));
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  press("More for this image");
  await isRead();
  drawn.length = 0;
  fireEvent.click(await entry(/^Copy(?! without)/));
  await waitFor(() =>
    expect(happened).toEqual(['{"Lines":[{"Kind":"ImageCopied","DocNum":912001}]}', "copied image/png"]),
  );
  expect(drawn.map(([name]) => name).filter((name) => name === "stroke" || name === "fill")).toEqual([
    "stroke",
    "fill",
  ]);
  happened.length = 0;
  drawn.length = 0;
  press("More for this image");
  await chooseRead(/^Copy without drawings/);
  await waitFor(() =>
    expect(happened).toEqual([
      '{"Lines":[{"Kind":"ImageCopied","DocNum":912001,"IsWithoutDrawings":true}]}',
      "copied image/png",
    ]),
  );
  expect(drawn.map(([name]) => name)).not.toContain("stroke");
  // Without the line nothing is copied.
  happened.length = 0;
  instead.set("/api/v1/audit/trail/Lines", { status: 503, code: "audit_unavailable" });
  press("More for this image");
  await chooseRead(/^Copy without drawings/);
  await screen.findByText(/^Not copied/);
  expect(happened.filter((one) => one.startsWith("copied"))).toEqual([]);
  vi.restoreAllMocks();
});

const BOTH_WRITTEN = "born 3/17/1984, 000-45-1234";
const BOTH_MASKED = "born x/xx/xxxx, xxx-xx-1234";
/** As somebody else has written it there. */
const write = (on: object, text: string) =>
  serve("/api/v1/imagedraws", {
    method: "POST",
    body: JSON.stringify({ ...on, DrawType: "Text", DrawText: `20,20;${text}`, ColorDraw: -65536, FontSize: 12 }),
  });

test("who may not see birth dates and numbers sees their masks in the texts, and what goes out is whole", async () => {
  const happened = watchLeaving();
  permissions = [...mayEdit, { PermType: "ImageExport" }];
  await write({ DocNum: 912002 }, BOTH_WRITTEN);
  await write({ MountNum: 912 }, BOTH_WRITTEN);
  start("/patients/912/images?document=912002");
  const words = await screen.findByText(/^Drawn on it/, {}, { timeout: 15_000 });
  expect(words.textContent).toContain(`the text "${BOTH_MASKED}"`);
  press("More for this image");
  await isRead();
  drawn.length = 0;
  fireEvent.click(await entry(/^Export/));
  await waitFor(() => expect(happened.at(-1)).toMatch(/^file /));
  expect(drawn.find(([name]) => name === "fillText")?.[1]).toBe(BOTH_WRITTEN);

  fireEvent.click(item(/Full mouth/));
  const ofMount = await screen.findByText(/^Drawn on it:.*Watch this/);
  expect(ofMount.textContent).toContain(`the text "${BOTH_MASKED}"`);
  expect(document.body.innerHTML).not.toMatch(/1984|000-45/);
  vi.restoreAllMocks();
});
test("each right shows its own in a text", async () => {
  permissions = [...mayEdit, { PermType: "PatientDOBView" }];
  await write({ DocNum: 912002 }, BOTH_WRITTEN);
  start("/patients/912/images?document=912002");
  await screen.findByText(/the text "born 3\/17\/1984, xxx-xx-1234"/, {}, { timeout: 15_000 });
});

test("Print: what shows, with the heading of a mount, and the line in the log before the print window", async () => {
  const happened = watchLeaving();
  HTMLImageElement.prototype.decode = async () => {};
  const papers: string[][] = [];
  vi.stubGlobal("print", () => {
    happened.push("print");
    const sheets = [...document.querySelectorAll("body > [data-paper] > section")];
    papers.push(...sheets.map((one) => [...one.querySelectorAll("p")].map((line) => line.textContent ?? "")));
  });
  start("/patients/912/images?mount=912");
  await tree();
  await screen.findByRole("option", { name: /^Slot 1,/ });
  fireEvent.contextMenu(item(/Full mouth/));
  await chooseRead(/^Print/);
  await waitFor(() => expect(happened.length + screen.queryAllByText(/^Not printed/).length).toBe(2), {
    timeout: 10_000,
  });
  expect(screen.queryByText(/^Not printed/)?.textContent).toBeUndefined();
  expect(happened).toEqual(['{"Kind":"Mount","MountNum":912,"Action":"Printed"}', "print"]);
  expect(papers[0]?.slice(0, 2)).toEqual(["Sample, P912", "DOB: 03/12/1985"]);
  fireEvent(window, new Event("afterprint"));
  expect(document.querySelector("[data-paper]")).toBeNull();

  fireEvent.click(item(/Bitewing right/));
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  press("More for this image");
  await chooseRead(/^Print/);
  await waitFor(() => expect(happened).toHaveLength(4));
  expect(happened[3]).toBe("print");
  expect(happened[2]).toBe('{"Kind":"Image","DocNum":912001,"Action":"Printed"}');
  fireEvent(window, new Event("afterprint"));
  vi.restoreAllMocks();
});

test("Print All in Category: the images at once, each PDF by itself, and what isn't printed by name", async () => {
  const happened = watchLeaving();
  HTMLImageElement.prototype.decode = async () => {};
  let pages = 0;
  vi.stubGlobal("print", () => {
    happened.push("print");
    pages = document.querySelectorAll("body > [data-paper] > section").length;
  });
  start("/patients/912/images");
  await tree();
  fireEvent.contextMenu(item(/^X-rays/));
  fireEvent.click(await entry(/^Print All in Category/));
  const box = await inPlainPanel("Print All in Category");
  const count = Number(box.getByRole("heading", { name: /^\d+ images, each on a page/ }).textContent?.split(" ")[0]);
  expect(count).toBeGreaterThan(1);
  expect(box.getByText(/Full mouth/)).toBeTruthy();
  await expectNoAxeFaults();
  drawn.length = 0;
  fireEvent.click(box.getByRole("button", { name: "Print" }));
  await waitFor(() => expect(happened.at(-1)).toBe("print"), { timeout: 10_000 });
  // One of them has a line and a finding, which go along.
  expect(drawn.filter(([what]) => what === "stroke" || what === "fill")).toHaveLength(2);
  expect([pages, happened.length]).toEqual([count, count + 1]);
  expect(happened.slice(0, -1).every((one) => one.includes('"Kind":"Image"'))).toBe(true);
  fireEvent(window, new Event("afterprint"));

  fireEvent.click(item(/^Forms/));
  press("Print All in Category");
  const letters = await inPlainPanel("Print All in Category");
  fireEvent.click(letters.getAllByRole("button", { name: /^Print / })[0] as HTMLElement);
  happened.length = 0;
  const paper = await inPlainPanel("Print");
  await waitFor(() =>
    expect(happened).toEqual([expect.stringMatching(/^{"Kind":"ImagePdf",.*"Action":"Previewed"}$/)]),
  );
  const button = await paper.findByRole("button", { name: "Print" });
  await waitFor(() => expect(document.querySelector("[data-panel] iframe")).toBeTruthy());
  Object.defineProperty(document.querySelector("[data-panel] iframe"), "contentWindow", {
    value: { focus: () => {}, print: () => happened.push("print") },
  });
  // Each press is a print of its own, and what the audit trail didn't take can be entered afterwards.
  for (const count of [1, 2]) {
    fireEvent.click(button);
    await waitFor(() => expect(happened.filter((one) => one.includes('"Printed"')).length).toBe(count));
  }
  instead.set("/api/v1/audit/trail/Printing", { status: 503, code: "audit_unavailable" });
  fireEvent.click(button);
  await paper.findByText("The audit trail doesn't have this print yet.");
  instead.clear();
  fireEvent.click(paper.getByRole("button", { name: "Enter it" }));
  await waitFor(() => expect(paper.queryByText(/doesn't have this print yet/)).toBeNull());
  vi.restoreAllMocks();
});

test("what is open and how wide the list is stays for the person, and is sent once one is through with it", async () => {
  const kept = () => settings;
  start("/patients/912/images");
  await tree();
  await act(() => new Promise((done) => setTimeout(done, 500)));
  settings.length = 0;
  press("Expand All");
  press("Collapse All");
  fireEvent.doubleClick(item(/^Letters/));
  await waitFor(() => expect(kept().length).toBe(1), { timeout: 3000 });
  const row = (Fkey: number, ValueString: string | null) => ({ FkeyType: "ImageCategoryExpanded", Fkey, ValueString });
  expect(kept()[0]).toContainEqual(row(102, null));
  expect(kept()[0]).toContainEqual(row(105, ""));
  const edge = screen.getByRole("separator", { name: "Width of the list" });
  const from = Number(edge.getAttribute("aria-valuenow"));
  for (let count = 0; count < 2; count++) fireEvent.keyDown(edge, { key: "ArrowRight" });
  expect(edge.getAttribute("aria-valuenow")).toBe(String(from + 32));
  fireEvent.blur(edge);
  await waitFor(() => expect(kept().length).toBe(2), { timeout: 3000 });
  expect(kept()[1]).toEqual([{ FkeyType: "ImageSelectorWidth", Fkey: 0, ValueString: String(from + 32) }]);
  edge.setPointerCapture = () => {};
  fireEvent.pointerDown(edge, { button: 0, clientX: 300, pointerId: 1 });
  fireEvent.pointerMove(edge, { clientX: 2000, pointerId: 1 });
  expect(edge.getAttribute("aria-valuenow")).toBe("480");
  fireEvent.pointerUp(edge, { clientX: 2000, pointerId: 1 });
  await waitFor(() => expect(kept().length).toBe(3), { timeout: 3000 });
});

test("the list can be put away for a larger image, and above the image stand its teeth", async () => {
  start("/patients/912/images?document=912001");
  await tree();
  expect(await screen.findByText(/ · Teeth: 2, 3, 30, 31/)).toBeTruthy();
  const parts = screen.getByRole("navigation", { name: "Images of this patient" }).parentElement;
  press("Hide the list");
  expect(parts?.dataset.away).toBe("true");
  const list = screen.getByRole("button", { name: "List" });
  expect(document.activeElement).toBe(list);
  fireEvent.click(list);
  expect([parts?.dataset.away, parts?.dataset.list]).toEqual(["false", "open"]);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Hide the list" }));
  await expectNoAxeFaults(main());
});

test("who may not export an image of that day can't download it, and hears why", async () => {
  permissions = [{ PermType: "ImageExport", DateLimit: "2026-12-31" }];
  start("/patients/912/images?document=912001");
  await more();
  expect((await screen.findAllByText(/"Image Export" reaches only to what is dated after 12\/31\/2026/)).length).toBe(
    2,
  );
  expect(screen.getByRole("menuitem", { name: /^Export/ }).getAttribute("aria-disabled")).toBe("true");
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
  await screen.findByRole("heading", { level: 1, name: "Bitewing right" });
  await waitFor(() => expect(openings()).toBe(2));
  cleanup();
  asked.length = 0;
  start("/images/912705");
  await screen.findByText("Image 5 of 16");
  for (const number of [6, 7]) {
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await screen.findByRole("application", { name: new RegExp(`^Full mouth ${number}`) });
  }
  expect(openings()).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "The whole mount" }));
  await tree();
  await waitFor(() => expect(openings()).toBe(2));
});

// ---- Enhance ---------------------------------------------------------------------------------------------------------------------------

const mayEdit = [{ PermType: "ImageEdit" }, { PermType: "ImageAdjustPresets" }];
const slider = (name: string) => screen.getByRole<HTMLInputElement>("slider", { name });
/** One step of a slider, as the mouse makes it, without letting go. */
const move = (name: string, value: number) => {
  fireEvent.pointerDown(slider(name));
  fireEvent.input(slider(name), { target: { value: String(value) } });
};
const letGo = (name: string) => slider(name).dispatchEvent(new Event("change", { bubbles: true }));
const looks = () => saves.filter(({ what }) => what === "POST /documents/Adjustments").map(({ body }) => body.Items);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const isPressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
const enhance = async (address: string) => {
  start(address);
  await screen.findByRole("region", { name: "Enhance" });
  await screen.findByRole("button", { name: "Our bitewings" });
  await screen.findByRole("application");
};

test("a slider is saved when it is let go, and Ctrl+Z takes it back", async () => {
  permissions = mayEdit;
  await enhance("/images/912705");
  expect(isPressed("Original")).toBe("true");
  pictures.length = 0;
  for (const value of [10, 30]) move("Sharpen", value);
  expect([slider("Sharpen").value, looks().length]).toEqual(["30", 0]);
  await act(async () => void letGo("Sharpen"));
  const filters = { Gamma: 1, Smooth: "Off", IsAutoContrast: false, IsInverted: false };
  await waitFor(() => expect(looks()).toEqual([[{ DocNum: 912705, Filters: { ...filters, Sharpen: 30 } }]]));
  // Its samples are the same: the server says so, and they aren't sent again.
  await waitFor(() => expect(pictures).toEqual(['912705 by itself "f912705"']));

  await waitFor(() => {
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(looks().length).toBe(2);
  });
  await waitFor(() => expect(slider("Sharpen").value).toBe("0"));
  await expectNoAxeFaults(main());
});

test("with the arrow keys it is saved once, when they rest or when somebody goes on", async () => {
  permissions = mayEdit;
  await enhance("/images/912705");
  const step = (value: number) => {
    fireEvent.input(slider("Brightness"), { target: { value: String(value) } });
    letGo("Brightness");
  };
  for (const value of [1, 2, 3]) act(() => step(value));
  expect(looks()).toEqual([]);
  await waitFor(() => expect(looks().length).toBe(1));
  act(() => step(4));
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  await waitFor(() => expect(looks().length).toBe(2));
  expect(looks()[1]).toMatchObject([{ DocNum: 912705 }]);
});

test("after a no the image shows what is stored, and says why", async () => {
  permissions = mayEdit;
  await enhance("/images/912705");
  instead.set("/api/v1/documents/Adjustments", { status: 403, code: "forbidden" });
  fireEvent.click(screen.getByRole("checkbox", { name: "Invert" }));
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "Invert" }).checked).toBe(true);
  await screen.findByText(/^Not saved\./);
  await waitFor(() => expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "Invert" }).checked).toBe(false));
});

test("presets: one click; an own one is changed from where the sliders stand, renamed and deleted", async () => {
  permissions = mayEdit;
  await enhance("/images/912704");
  await act(async () => press("Our bitewings"));
  await waitFor(() => expect(isPressed("Our bitewings")).toBe("true"));
  // An X-ray of this kind keeps its window.
  expect(looks()).toEqual([
    [
      {
        DocNum: 912704,
        Filters: { Gamma: 0.95, Sharpen: 25, Smooth: "Off", IsAutoContrast: false, IsInverted: false },
      },
    ],
  ]);
  move("Sharpen", 60);
  await act(async () => void letGo("Sharpen"));
  await waitFor(() => expect(isPressed("Our bitewings")).toBe("false"));
  press("Change the preset Our bitewings");
  await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name: /^Update/ })));
  await waitFor(() => expect(isPressed("Our bitewings")).toBe("true"));

  fireEvent.contextMenu(screen.getByRole("button", { name: "Our bitewings" }));
  fireEvent.click(screen.getByRole("menuitem", { name: /^Rename/ }));
  fireEvent.input(screen.getByLabelText(/^New name/), { target: { value: " " } });
  press("Rename");
  expect(screen.getByText("Please enter a name.")).toBeTruthy();
  fireEvent.input(screen.getByLabelText(/^New name/), { target: { value: "Night" } });
  press("Rename");
  await screen.findByRole("button", { name: "Night" });

  press("Save as preset…");
  fireEvent.input(screen.getByLabelText("Name of the new preset"), { target: { value: "Day" } });
  press("Save preset");
  await screen.findByRole("button", { name: "Day" });
  // Two with the same look: the first is the one that is pressed.
  press("Change the preset Night");
  fireEvent.click(screen.getByRole("menuitem", { name: /^Delete/ }));
  await screen.findByRole("heading", { name: "Delete the preset Night?" });
  press("Delete");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Night" })).toBeNull());
});

test("all in mount: asks with their number, and sends what each may take", async () => {
  permissions = mayEdit;
  await enhance("/images/912705");
  await waitFor(() => expect(screen.getByText("Image 5 of 16")).toBeTruthy());
  press("All in mount…");
  await screen.findByRole("heading", { name: "Give all 16 images of this mount these settings?" });
  press("Change all");
  await waitFor(() => expect(looks()[0]).toHaveLength(16));
  await screen.findByText("16 images look like this one");
});

test("Enhance, or the key A, beside the list and in a mount opens the image large at its controls", async () => {
  permissions = mayEdit;
  start("/patients/912/images?document=912002");
  await tree();
  await facts(/zoom/);
  fireEvent.keyDown(document.body, { key: "a" });
  await waitFor(() => expect(location.pathname).toBe("/images/912002"));
  const preset = () => document.activeElement?.closest("fieldset, div")?.textContent ?? "";
  await waitFor(() => expect(preset()).toContain("Original"), { timeout: 5000 });
  cleanup();
  start("/patients/912/images?mount=912");
  fireEvent.contextMenu(await screen.findByRole("option", { name: /^Slot 5/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Enhance/ }));
  await waitFor(() => expect(location.pathname).toBe("/images/912705"));
  await waitFor(() => expect(preset()).toContain("Original"), { timeout: 5000 });
});

test("the key O shows it as it was taken until the next click, and saves nothing", async () => {
  permissions = mayEdit;
  await enhance("/images/912002");
  const facts = () => screen.getByText(/12 bit/).textContent;
  await waitFor(() => expect(facts()).toContain("auto contrast"));
  fireEvent.keyDown(document.body, { key: "o" });
  expect(facts()).not.toContain("auto contrast");
  fireEvent.pointerDown(main());
  await waitFor(() => expect(facts()).toContain("auto contrast"));
  expect(saves).toEqual([]);
});

test("without the right everything of Enhance stays, moves nothing, and says what is needed", async () => {
  permissions = [];
  await enhance("/images/912705");
  const why = 'You need the permission "Image Edit".';
  expect(screen.getByRole("slider", { name: "Gamma", description: why })).toBeTruthy();
  move("Gamma", 2);
  letGo("Gamma");
  press("Caries");
  expect(slider("Gamma").value).toBe("1");
  expect(saves).toEqual([]);
  await expectNoAxeFaults(main());
});

/** The images that got their first brightness and contrast, with what the page worked out. */
const prepared = () =>
  byItself.flatMap(({ what, body }) =>
    what.endsWith("/Prepare") ? [{ docNum: Number(what.split("/")[2]), ...(body.Window as object) }] : [],
  );

test("an X-ray that came by the folder shows all its grays until its first brightness and contrast are given", async () => {
  const unavailable = { status: 503, code: "unavailable" };
  instead.set("/api/v1/documents/913014/Prepare", unavailable);
  const tries = () => asked.filter((one) => one.endsWith("/Prepare")).length;
  start("/patients/913/images?document=913001");
  await waitFor(() => expect(tries()).toBe(1));
  cleanup();

  // Who opens it tries again, and hears nothing of it when it fails.
  await enhance("/images/913014");
  await waitFor(() => expect(tries()).toBe(2));
  expect(slider("Contrast").value).toBe("0");
  expect(screen.queryByRole("alert")).toBeNull();
  cleanup();

  instead.clear();
  await enhance("/images/913014");
  await waitFor(() => expect(slider("Contrast").value).not.toBe("0"));
  const [given] = prepared() as { docNum: number; WindowingMin: number; WindowingMax: number }[];
  const window = { min: given?.WindowingMin ?? 0, max: given?.WindowingMax ?? 0 };
  expect(slider("Contrast").value).toBe(String(levelsOfWindow(window).contrast));
  expect(screen.queryByRole("button", { name: /^Undo/ })?.getAttribute("aria-disabled")).not.toBe("false");
  cleanup();
  for (const docNum of [913014, 913001, 913003]) {
    start(`/images/${docNum}`);
    await screen.findByRole("application");
    cleanup();
  }
  expect(prepared()).toHaveLength(1);
  expect(tries()).toBe(3);
  expect(saves).toEqual([]);
});

// ---- Flip, rotate, crop ----------------------------------------------------------------------------------------------------------------

const turns = () => saves.filter(({ what }) => what.startsWith("PUT /documents/")).map(({ body }) => body);
const lies = () => screen.getByText(/zoom \d+%/).textContent;
const facts = (words: RegExp) => waitFor(() => expect(lies()).toMatch(words));
const undo = () => fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
const fromMenu = async (name: RegExp) => {
  press("More for this image");
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};

test("flipped and rotated it is saved at once, and Ctrl+Z takes one after the other back", async () => {
  permissions = mayEdit;
  await enhance("/images/912705");
  press("+90, Rotate Right");
  await facts(/turned 90° clockwise/);
  press("Flip");
  await facts(/turned 270° clockwise · flipped/);
  press("180, Rotate 180");
  await facts(/turned 90° clockwise · flipped/);
  expect(turns()).toEqual([
    { DegreesRotated: 90, Reason: "RotateRight" },
    { IsFlipped: true, DegreesRotated: 270, Reason: "Flip" },
    { DegreesRotated: 90, Reason: "Rotate180" },
  ]);
  expect(screen.queryByText(/only/i)).toBeNull();
  undo();
  await facts(/turned 270° clockwise · flipped/);
  undo();
  await facts(/turned 90° clockwise · measured by the mount's scale/);
  undo();
  await facts(/^((?!turned).)*$/);
  expect(turns().at(-1)).toEqual({ DegreesRotated: 0, Reason: "RotateLeft" });
  await expectNoAxeFaults(main());
});

test("a right click on the image beside the list turns it or does what its menu has, and a double click opens it", async () => {
  permissions = mayEdit;
  start("/patients/912/images?document=912003");
  await facts(/zoom/);
  const picture = screen.getByRole("application");
  picture.setPointerCapture = () => {};
  const rightClick = async (name: string) => {
    const at = { pointerId: 1, button: 2, clientX: 50, clientY: 50 };
    fireEvent.pointerDown(picture, at);
    fireEvent.pointerUp(picture, at);
    await screen.findByRole("menu", { name: /^What to do with it, Smile, front/ });
    fireEvent.click(screen.getByRole("menuitem", { name }));
  };
  await rightClick("Rotate Right");
  await facts(/turned 90° clockwise/);
  expect(turns()).toEqual([{ DegreesRotated: 90, Reason: "RotateRight" }]);
  undo();
  await facts(/^((?!turned).)*$/);
  await rightClick("Find Tasks");
  await screen.findByRole("heading", { name: "Find Tasks" });
  fireEvent.doubleClick(picture);
  await waitFor(() => expect(location.pathname).toBe("/images/912003"));
  await facts(/zoom/);
  fireEvent.contextMenu(screen.getByRole("application"), { button: -1 });
  const menu = await screen.findByRole("menu");
  expect(within(menu).getByRole("menuitem", { name: /^Size/ })).toBeTruthy();
  await expectNoAxeFaults(menu);
});

test("whose scale it is stands beside each length: the image's, the practice's usual one, or that of the mount", async () => {
  const usual = { PrefNum: 3, PrefName: "ImagingDefaultScaleValue", ValueString: "10 1 mm" };
  madeUpLists.Prefs.push(usual);
  try {
    start("/images/912002");
    await facts(/measured by the practice's usual scale/);
    press("Measure");
    const picture = screen.getByRole("application");
    fireEvent.keyDown(picture, { key: "Enter" });
    for (let i = 0; i < 2; i++) fireEvent.keyDown(picture, { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(picture, { key: "Enter" });
    await screen.findByText(/^Length [\d.]+ mm, by the practice's usual scale$/);
    // To look at it stores nothing.
    expect(saves).toEqual([]);
    cleanup();
    // Its own goes first.
    start("/images/912001");
    await facts(/measured by the image's scale/);
    cleanup();
    start("/images/912705");
    await facts(/measured by the mount's scale/);
  } finally {
    madeUpLists.Prefs.splice(madeUpLists.Prefs.indexOf(usual), 1);
  }
});

test("an image in a slot keeps showing the same part when it is turned, and one cropped aside isn't turned", async () => {
  permissions = mayEdit;
  await enhance("/images/912705");
  const crop = screen.getByRole("button", { name: "Crop" });
  expect(crop.getAttribute("aria-disabled")).toBe("true");
  await fromMenu(/^Size/);
  fireEvent.change(screen.getByRole("textbox", { name: /^Zoom/ }), { target: { value: "200" } });
  press("Save");
  await facts(/cropped to 457 × 350/);
  press("-90, Rotate Left");
  await facts(/turned 270° clockwise · cropped to 350 × 457/);
  expect(turns()).toEqual([
    { CropW: 457, CropH: 350, Reason: "Size" },
    { DegreesRotated: 270, CropW: 350, CropH: 457, Reason: "RotateLeft" },
  ]);
  cleanup();
  await enhance("/images/912704");
  press("+90, Rotate Right");
  await screen.findByText("Remove crop before attempting to change rotation.");
  press("Flip");
  await waitFor(() => expect(turns().length).toBe(3));
  expect(turns()[2]).toEqual({ IsFlipped: true, Reason: "Flip" });
});

test("a single photo is cropped to a rectangle after a question, and Size/Rotation removes the crop", async () => {
  permissions = mayEdit;
  await enhance("/images/912003");
  const draw = () => {
    const picture = screen.getByRole("application");
    press("Crop");
    fireEvent.keyDown(picture, { key: "Enter" });
    for (let i = 0; i < 10; i++) fireEvent.keyDown(picture, { key: "ArrowRight", shiftKey: true });
    for (let i = 0; i < 8; i++) fireEvent.keyDown(picture, { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(picture, { key: "Enter" });
  };
  draw();
  await screen.findByRole("heading", { name: "Crop to Rectangle?" });
  press("Cancel");
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Crop to Rectangle?" })).toBeNull());
  expect(turns()).toEqual([]);
  fireEvent.keyDown(screen.getByRole("application"), { key: "Escape" });
  draw();
  const question = (await screen.findByRole("heading", { name: "Crop to Rectangle?" })).parentElement as HTMLElement;
  fireEvent.click(within(question).getByRole("button", { name: "Crop" }));
  await facts(/cropped to 100 × 80/);
  expect(turns()).toEqual([{ CropX: 50, CropY: -40, CropW: 100, CropH: 80, Reason: "Crop" }]);

  await fromMenu(/^Size/);
  const size = screen.getByRole("region", { name: "Size/Rotation" });
  expect(size.textContent).toContain("100 × 80");
  fireEvent.change(within(size).getByRole("textbox"), { target: { value: "2,5" } });
  press("Save");
  expect(within(size).getByText(/^A number/)).toBeTruthy();
  await expectNoAxeFaults(main());
  press("Remove crop");
  await facts(/^((?!cropped).)*$/);
  fireEvent.change(within(size).getByRole("textbox"), { target: { value: "-2.5" } });
  press("Save");
  await facts(/turned 357.5° clockwise/);
  expect(turns().slice(1)).toEqual([
    { CropX: 0, CropY: 0, CropW: 0, CropH: 0, Reason: "Size" },
    { DegreesRotated: -2.5, Reason: "Size" },
  ]);
});

test("a rectangle isn't saved for an image that somebody has turned meanwhile", async () => {
  permissions = mayEdit;
  await enhance("/images/912003");
  press("Crop");
  const picture = screen.getByRole("application");
  for (const key of ["Enter", "ArrowRight", "ArrowDown", "Enter"]) fireEvent.keyDown(picture, { key, shiftKey: true });
  await screen.findByRole("heading", { name: "Crop to Rectangle?" });
  await act(async () => screen.getByRole("button", { name: "+90, Rotate Right", hidden: true }).click());
  await facts(/turned 90°/);
  const question = screen.getByRole("heading", { name: "Crop to Rectangle?" }).parentElement as HTMLElement;
  fireEvent.click(within(question).getByRole("button", { name: "Crop" }));
  await screen.findByText(/^Somebody has turned the image meanwhile/);
  expect(turns()).toEqual([{ DegreesRotated: 90, Reason: "RotateRight" }]);
});

test("without a yes of the server it lies as it did: a refusal, no answer, and another's change", async () => {
  permissions = mayEdit;
  await enhance("/images/912705");
  const puts = () => asked.filter((one) => one === "PUT /api/v1/documents/912705").length;
  instead.set("/api/v1/documents/912705", { status: 503, code: "save_in_doubt" });
  press("Flip");
  await screen.findByText(/It may have been saved/);
  expect(puts()).toBe(1);
  expect(lies()).not.toContain("flipped");
  instead.set("/api/v1/documents/912705", { status: 412, code: "precondition_failed" });
  press("Flip");
  await waitFor(() => expect(puts()).toBe(2));
  await screen.findByText(/^Not saved\./);
  expect(lies()).not.toContain("flipped");
});

test("without the right the buttons stay and say what is needed", async () => {
  permissions = [];
  await enhance("/images/912003");
  for (const name of ["Crop", "Flip", "180, Rotate 180"])
    expect(screen.getByRole("button", { name, description: /"ImageEdit"|Image Edit/ })).toBeTruthy();
  press("Flip");
  expect(asked.some((one) => one.startsWith("PUT"))).toBe(false);
});

// ---- The slots of a mount --------------------------------------------------------------------------------------------------------------

const mayAll = [...mayEdit, { PermType: "ImageDelete" }, { PermType: "ImageCreate" }];
const places = () => saves.filter(({ what }) => what.includes("/mounts/912/")).map(({ body }) => body);
const inMount = () => within(screen.getByRole("listbox", { name: "Full mouth" })).getAllByRole("option");
const slot = (number: number) => inMount()[number - 1] as HTMLElement;
/** What stands in a slot, for those who hear it. */
const words = (number: number) => slot(number).querySelector(".only-read")?.textContent;
const holds = (number: number, text: string) => waitFor(() => expect(words(number)).toContain(text));
const choose = async (place: HTMLElement, name: RegExp) => {
  fireEvent.contextMenu(place);
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const openMount = async () => {
  // Every picture is near the view.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      #seen: (entries: { isIntersecting: boolean }[]) => void;
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        this.#seen = seen;
      }
      observe() {
        this.#seen([{ isIntersecting: true }]);
      }
      disconnect() {}
    },
  );
  start("/patients/912/images?mount=912");
  await screen.findByRole("listbox", { name: "Full mouth" });
  await waitFor(() => expect(slot(16).querySelector("image")).toBeTruthy());
};
const drag = (from: HTMLElement, to: Element | null, { dropped = true } = {}) => {
  document.elementFromPoint = () => to;
  const mouse = { pointerId: 1, isPrimary: true, button: 0 };
  fireEvent.pointerDown(from, { ...mouse, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(from, { ...mouse, clientX: 60, clientY: 40 });
  if (!dropped) return;
  fireEvent.pointerUp(from, { ...mouse, clientX: 60, clientY: 40 });
  fireEvent.click(from);
};
const transformOf = (number: number) => slot(number).querySelector("image")?.getAttribute("transform");

test("an image is dragged to another slot, and Ctrl+Z brings both back", async () => {
  permissions = mayAll;
  await openMount();
  drag(slot(1), slot(7), { dropped: false });
  expect(screen.getByText("Changes places with slot 7")).toBeTruthy();
  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.pointerUp(slot(1), { pointerId: 1, clientX: 60, clientY: 40 });
  expect(screen.queryByText("Changes places with slot 7")).toBeNull();

  drag(slot(1), slot(7));
  await holds(7, "Full mouth 1,");
  await holds(1, "Full mouth 7");
  expect(places()).toEqual([
    expect.objectContaining({
      Gesture: "MoveToSlot",
      MountItemNum: 7,
      InSlot: expect.objectContaining({ DocNum: 912707 }),
    }),
  ]);
  expect(screen.getByText("Slot 1 and slot 7 changed places")).toBeTruthy();
  expect(slot(7).getAttribute("aria-selected")).toBe("true");
  undo();
  await holds(1, "Full mouth 1,");
  expect(screen.queryByText("Slot 1 and slot 7 changed places")).toBeNull();
  // Dropped where it was, or beside everything: nothing is sent.
  drag(slot(1), slot(1));
  drag(slot(1), null);
  expect(places()).toHaveLength(2);
  await expectNoAxeFaults(main());
});

test("out of its slot, and by the menu into the first free one or any other", async () => {
  permissions = mayAll;
  await openMount();
  const beside = () => screen.getByRole("region", { name: "Unmounted" });
  drag(slot(2), beside());
  await holds(2, "empty");
  const image = () => within(beside()).getByRole("option", { name: /Full mouth 2/ });
  await choose(image(), /^Remount into slot 2$/);
  await holds(2, "Full mouth 2");
  await choose(slot(2), /^Unmount/);
  await holds(2, "empty");
  await choose(image(), /^Move to slot/);
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Slot 18,.*empty/ }));
  await holds(18, "Full mouth 2");
  await waitFor(() => expect(document.activeElement).toBe(slot(18)));
  expect(places().map(({ Gesture }) => Gesture)).toEqual(["Unmount", "Remount", "Unmount", "Remount"]);
});

test("Adjust: the keys move the picture, it is saved once when the key is let go, and the mouse does the same", async () => {
  permissions = mayAll;
  await openMount();
  fireEvent.click(slot(5));
  const before = transformOf(5);
  press("Adjust");
  expect(document.activeElement).toBe(slot(5));
  for (let count = 0; count < 3; count++) fireEvent.keyDown(slot(5), { key: "ArrowRight" });
  const moved = transformOf(5);
  expect(moved).not.toBe(before);
  expect(turns()).toEqual([]);
  fireEvent.keyUp(slot(5), { key: "ArrowRight" });
  await waitFor(() => expect(turns()).toHaveLength(1));
  // Three times six pixels of the mount to the right, in pixels of the image.
  expect(turns()[0]).toEqual({ CropX: -55, CropW: 913, CropH: 700, Reason: "Adjust" });
  // The image comes anew after the save, and on a busy computer not in the same moment.
  await waitFor(() => expect(transformOf(5)).toBe(moved));
  drag(slot(5), slot(8));
  await waitFor(() => expect(turns()).toHaveLength(2));
  expect(turns()[1]).toMatchObject({ Reason: "Adjust" });
  expect(places()).toEqual([]);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(isPressed("Pan")).toBe("true");
  undo();
  await waitFor(() => expect(transformOf(5)).toBe(moved));
  undo();
  await waitFor(() => expect(transformOf(5)).toBe(before));
});

test("the buttons turn the chosen image, and say why when there is none", async () => {
  permissions = mayAll;
  await openMount();
  press("Flip");
  expect(screen.getByText("Choose an image in the mount first.", { selector: "span:not([hidden])" })).toBeTruthy();
  fireEvent.click(slot(17));
  press("Flip");
  expect(screen.getByText("This slot is empty.", { selector: "span:not([hidden])" })).toBeTruthy();
  fireEvent.click(slot(5));
  press("+90, Rotate Right");
  await waitFor(() => expect(turns()).toEqual([{ DegreesRotated: 90, Reason: "RotateRight" }]));
  await choose(slot(5), /^Size\/Rotation/);
  await waitFor(() =>
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Degrees rotated" }).value).toBe("90"),
  );
  press("Fit 1");
  expect(isPressed("Fit 1")).toBe("true");
  expect(document.activeElement).toBe(slot(5));
  await waitFor(() => expect(slot(5).querySelectorAll("image")).toHaveLength(2));
  await expectNoAxeFaults(main());
});

test("to the list as a single image, and an unmounted one deleted, each after a question", async () => {
  permissions = mayAll;
  await openMount();
  await choose(slot(8), /^Save as Single Image/);
  await screen.findByRole("heading", { name: "Save this image as a single image?" });
  press("Cancel");
  expect(places()).toEqual([]);
  await choose(slot(8), /^Save as Single Image/);
  await screen.findByRole("heading", { name: "Save this image as a single image?" });
  press("Save as Single Image");
  await holds(8, "empty");
  await waitFor(() => expect(item(/Full mouth 8/)).toBeTruthy());

  const retaken = () => screen.queryByRole("option", { name: "Retake" });
  await choose(retaken() as HTMLElement, /^Delete/);
  await screen.findByRole("heading", { name: "Permanently delete this image?" });
  press("Delete");
  await waitFor(() => expect(retaken()).toBeNull());
  expect(saves.at(-1)?.what).toBe("DELETE /documents/912717");
});

test("a move that nobody knows of is asked about and never sent again by itself, and another's change is shown", async () => {
  permissions = mayAll;
  await openMount();
  const posts = () => asked.filter((one) => one === "POST /api/v1/mounts/912/Place").length;
  instead.set("/api/v1/mounts/912/Place", { status: 503, code: "save_in_doubt" });
  drag(slot(1), slot(7));
  await screen.findByText(/^No answer came, so it may be done already\./);
  expect(posts()).toBe(1);
  instead.set("/api/v1/mounts/912/Place", { status: 412, code: "precondition_failed" });
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText(/^Not saved\./);
  expect(words(1)).toContain("Full mouth 1,");
});

test("Retake X-ray goes to X-ray Capture for that slot, and nothing has moved yet", async () => {
  permissions = mayAll;
  await openMount();
  await choose(slot(3), /^Retake X-ray/);
  await waitFor(() => expect(location.pathname).toBe("/patients/912/capture"));
  expect(location.search).toMatch(/^\?mount=912&slot=\d+$/);
  expect(saves).toEqual([]);
});

test("without the right nothing moves, and it is said what is needed", async () => {
  permissions = [];
  await openMount();
  drag(slot(1), slot(7));
  await screen.findByText(/"ImageEdit"|Image Edit/, { selector: "[role=status] *" });
  fireEvent.contextMenu(slot(1));
  for (const name of [/^Move to slot/, /^Unmount/, /^Save as Single Image/, /^Retake X-ray/])
    expect((await screen.findByRole("menuitem", { name })).getAttribute("aria-disabled")).toBe("true");
  expect(places()).toEqual([]);
});

// ---- Whole images and mounts, and their details ----------------------------------------------------------------------------------------

const pressIn = async (question: RegExp, name: string) => {
  const box = (await screen.findByRole("heading", { name: question })).parentElement as HTMLElement;
  const words = box.textContent;
  fireEvent.click(within(box).getByRole("button", { name }));
  return words;
};
const panel = () => document.querySelector<HTMLElement>("[data-panel]") as HTMLElement;
const inPanel = async (title: string) => {
  await waitFor(() => expect(panel()?.querySelector("h2")?.textContent).toBe(title));
  await waitFor(() => expect(panel().querySelector("input, [role=tree]")).toBeTruthy());
  return within(panel());
};
/** One without a field in it. */
const inPlainPanel = async (title: string) => {
  await waitFor(() => expect(panel()?.querySelector("h2")?.textContent).toBe(title));
  return within(panel());
};
const isOff = (entry: HTMLElement) => entry.getAttribute("aria-disabled") === "true";

test("one menu by right click in the list and in the strip, by the menu key, and at the image", async () => {
  permissions = [...mayAll, { PermType: "ImageExport" }];
  start("/patients/912/images?document=912001");
  await tree();
  const names = async () => {
    await waitFor(() => expect(screen.queryByText(/isn't read yet/)).toBeNull());
    const menu = screen.getByRole("menu");
    const found = within(menu)
      .getAllByRole("menuitem")
      .map((one) => one.textContent);
    await expectNoAxeFaults();
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    return found;
  };
  const all = [
    "Open largeEnter",
    "EnhanceA",
    "InfoAlt+Enter",
    "TeethT",
    'Note and Signature You need the permission "Image Signature Create".',
    "Find Tasks",
    "Print",
    "Export",
    expect.stringMatching(/^Copy( What is drawn.*)?Ctrl\+C$/),
    "Copy without drawings",
    "Download",
    "Group into Mount...",
    "Move to Patient...",
    "DeleteDel",
  ];
  fireEvent.contextMenu(item(/Periapical/), { clientX: 50, clientY: 60 });
  expect(item(/Periapical/).getAttribute("aria-selected")).toBe("true");
  expect(await names()).toEqual(all);
  const strip = screen.getByRole("listbox", { name: "X-rays" });
  fireEvent.contextMenu(within(strip).getByRole("option", { name: /Bitewing right/ }), { clientX: 5, clientY: 6 });
  expect(item(/Bitewing right/).getAttribute("aria-selected")).toBe("true");
  expect(await names()).toEqual(all);
  // As Chromium reports the menu key: by no button, and in the middle of what has the focus.
  const byKey = { button: -1, clientX: 156, clientY: 508 };
  for (const focused of [screen.getByRole("tree"), strip]) {
    fireEvent.contextMenu(focused, byKey);
    expect(await names()).toEqual(all);
  }
  // A right click beside the items is none on the chosen one.
  fireEvent.contextMenu(screen.getByRole("tree"), { button: 2, clientX: 156, clientY: 508 });
  expect(screen.queryByRole("menu")).toBeNull();
  press("More for this image");
  expect(await names()).toEqual(all);
  fireEvent.contextMenu(item(/Full mouth/));
  const split = await screen.findByRole("menuitem", { name: /^Split/ });
  await waitFor(() => expect(isOff(split)).toBe(false));
  expect(screen.queryByRole("menuitem", { name: /^Teeth/ })).toBeNull();
});

test("an image is deleted after a question that names it, and the one above is chosen", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912002");
  await tree();
  await screen.findByRole("heading", { name: /^Periapical/ });
  fireEvent.keyDown(screen.getByRole("tree"), { key: "Delete" });
  const words = await pressIn(/^Permanently delete this image/, "Cancel");
  expect(words).toContain('"Periapical, cropped and turned" of 03/03/2026');
  expect(saves).toEqual([]);
  await waitFor(() => expect(screen.queryByRole("heading", { name: /^Permanently/ })).toBeNull());
  await waitFor(() => {
    fireEvent.keyDown(screen.getByRole("tree"), { key: "Delete" });
    expect(screen.getByRole("heading", { name: /^Permanently/ })).toBeTruthy();
  });
  await pressIn(/^Permanently delete this image/, "Delete");
  await waitFor(() => expect(screen.queryByRole("treeitem", { name: /Periapical/ })).toBeNull());
  expect(saves.map(({ what }) => what)).toEqual(["DELETE /documents/912002"]);
  expect(screen.getAllByRole("treeitem", { selected: true })).toHaveLength(1);
});

test("a whole mount goes with each image that somebody saw in it", async () => {
  permissions = mayAll;
  await openMount();
  press("More for this mount");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Delete/ }));
  // The server's word of it comes before its answer, and nobody asks for the mount once more.
  let answer = () => {};
  instead.set("/api/v1/mounts/912", new Promise((done) => (answer = done)));
  const words = await pressIn(/^Delete the entire mount and all images/, "Delete");
  await waitFor(() => expect(asked.at(-1)).toBe("DELETE /api/v1/mounts/912"));
  const event = { EventNum: 1, Type: "mount.deleted", Resource: "mounts", Key: 912, PatNum: 912 };
  Stream.last?.say("change", { ...event, ServerDateTime: "2027-01-12T10:00:00Z" });
  await act(() => new Promise((done) => setTimeout(done, 300)));
  answer();
  expect(words).toContain('"Full mouth" of 05/14/2026 with its 17 images');
  await waitFor(() => expect(screen.queryByRole("treeitem", { name: /Full mouth/ })).toBeNull());
  expect(saves.map(({ what }) => what)).toEqual(["DELETE /mounts/912"]);
  expect(asked.slice(asked.indexOf("DELETE /api/v1/mounts/912")).filter((one) => one.includes("/912/View"))).toEqual(
    [],
  );
});

/** A deletion without an answer, and the two times that the page asks with the very same request what became of it. */
const ASKED = 3;

test("a delete that nobody knows of is said once the page has asked about it, and a refusal too", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912002");
  await tree();
  const sent = () => asked.filter((one) => one === "DELETE /api/v1/documents/912002").length;
  const remove = async () => {
    await choose(item(/Periapical/), /^Delete/);
    await pressIn(/^Permanently/, "Delete");
  };
  instead.set("/api/v1/documents/912002", { status: 503, code: "save_in_doubt" });
  await remove();
  await screen.findByText(/^It may have been deleted/, {}, { timeout: 9000 });
  expect(sent()).toBe(ASKED);
  instead.set("/api/v1/documents/912002", { status: 409, code: "on_a_sheet" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await remove();
  await screen.findByText(/^Not deleted\. No/);
  expect(sent()).toBe(ASKED + 1);
  expect(item(/Periapical/)).toBeTruthy();
});

test("to another patient: the question has both, and nothing of it stays with the first", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912002");
  await tree();
  await screen.findByRole("heading", { name: /^Periapical/ });
  await choose(item(/Periapical/), /^Move to Patient/);
  await waitFor(() => expect(panel()).toBeTruthy());
  const box = within(panel());
  await box.findByText("Sample, P912, born 03/12/1985, #912");
  expect(isOff(box.getByRole("button", { name: "Move..." }))).toBe(true);
  const pick = async (name: RegExp) => {
    fireEvent.click(box.getByRole("combobox", { name: /^To/ }));
    fireEvent.change(await screen.findByRole("combobox", { name: /^Search To/ }), { target: { value: "sample" } });
    fireEvent.click(await screen.findByRole("option", { name }));
  };
  await pick(/P912/);
  await box.findByText("This is the same patient.", { selector: "p" });
  expect(isOff(box.getByRole("button", { name: "Move..." }))).toBe(true);
  await pick(/P913/);
  await box.findByText("Born 03/13/1985");
  await expectNoAxeFaults();
  fireEvent.click(box.getByRole("button", { name: "Move..." }));
  const words = await pressIn(/^Move this image to the other patient/, "Move to Patient");
  expect(words).toContain("Sample, P912, born 03/12/1985, #912");
  expect(words).toContain("Sample, P913, born 03/13/1985, #913");
  await waitFor(() => expect(location.pathname).toBe("/patients/913/images"));
  expect(saves).toEqual([
    {
      what: "POST /documents/MoveToPatient",
      body: { PatNum: 913, Documents: [{ DocNum: 912002, ETag: expect.any(String) }] },
    },
  ]);
  await screen.findByRole("heading", { name: /^Periapical/ });
  expect(location.search).toBe("?document=912002");
  // Back at the first one it isn't there, not even until the list is read again.
  instead.set("/api/v1/imagesmodules/912", new Promise(() => {}));
  await selectElsewhere(912);
  await waitFor(() => expect(location.pathname).toBe("/patients/912/images"));
  await tree();
  press("Expand All");
  expect(item(/Bitewing right/)).toBeTruthy();
  expect(screen.queryByText(/Periapical/)).toBeNull();
});

test("to another patient goes an image only by who may create one there, and delete it here", async () => {
  permissions = [...mayEdit, { PermType: "ImageDelete" }];
  start("/patients/912/images?document=912002");
  await tree();
  await screen.findByRole("heading", { name: /^Periapical/ });
  fireEvent.contextMenu(item(/Periapical/));
  const move = await screen.findByRole("menuitem", { name: /^Move to Patient/ });
  expect(isOff(move)).toBe(true);
  expect(move.textContent).toContain("Image Create");
  expect(isOff(screen.getByRole("menuitem", { name: /^Delete/ }))).toBe(false);
});

test("the details of an X-ray that is there twice say how the display image was made", async () => {
  start("/patients/913/images?document=913001");
  await tree();
  await screen.findByRole("heading", { level: 2, name: /^Bitewing right/ });
  fireEvent.keyDown(document.body, { key: "Enter", altKey: true });
  const box = await inPanel("Item Info");
  await box.findByText(
    /^16-bit original: X-rays, \d\d\/\d\d\/2026\. Enhanced image from the sensor software \(High Definition\)\. The display image was rotated 90 degrees by the sensor software\./,
  );
  box.getByText("Rendering: vendor8-hd, sharpen 2, rotated 90 degrees");
  await expectNoAxeFaults();
  fireEvent.click(box.getByRole("button", { name: "Open the 16-bit original" }));
  await waitFor(() => expect(location.pathname).toBe("/images/913002"));
});

test("with PdfLaunchWindow a PDF opens in a window of its own, and isn't read beside the list", async () => {
  const launch = { PrefNum: 4, PrefName: "PdfLaunchWindow", ValueString: "1" };
  madeUpLists.Prefs.push(launch);
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  try {
    start("/patients/912/images");
    await tree();
    press("Expand All");
    fireEvent.click(await waitFor(() => item(/Consent/)));
    await screen.findByText(/^PDFs open in a window of their own/);
    expect(asked.some((one) => /\/File$/.test(one))).toBe(false);
    press("Open");
    fireEvent.doubleClick(item(/Consent/));
    expect(open.mock.calls).toEqual(Array(2).fill([expect.stringMatching(/^\/images\/912\d+$/), "_blank", "noopener"]));
  } finally {
    madeUpLists.Prefs.splice(madeUpLists.Prefs.indexOf(launch), 1);
    open.mockRestore();
  }
});

test("the details: only what was changed is saved, and a later date needs a right", async () => {
  permissions = [...mayEdit, { PermType: "ImagingModule" }];
  start("/patients/912/images?document=912001");
  await tree();
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  fireEvent.keyDown(document.body, { key: "Enter", altKey: true });
  const box = await inPanel("Item Info");
  await expectNoAxeFaults();
  const field = (name: RegExp) => box.getByRole<HTMLInputElement>("textbox", { name });
  fireEvent.change(field(/^Description/), { target: { value: "Bitewing, right side" } });
  fireEvent.change(field(/^Date/), { target: { value: "02/03/2026" } });
  await box.findByText(/^Not allowed to future date this image from 02\/02\/2026.*"Image Delete"/);
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  expect(saves).toEqual([]);
  fireEvent.change(field(/^Date/), { target: { value: "01/03/2026" } });
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await screen.findByRole("heading", { level: 2, name: "Bitewing, right side" });
  expect(turns()).toEqual([
    { Description: "Bitewing, right side", DateCreated: "2026-01-03T10:01:00-08:00", Reason: "ItemInfo" },
  ]);
  await waitFor(() => expect(item(/01\/03\/2026|01\/03\/26/)).toBeTruthy());

  // Its audit trail, and back again.
  await waitFor(() => expect(panel()).toBeNull());
  fireEvent.keyDown(document.body, { key: "Enter", altKey: true });
  fireEvent.click((await inPanel("Item Info")).getByRole("button", { name: "Audit Trail" }));
  const trail = await inPlainPanel("Audit Trail for Document");
  await waitFor(() => expect(asked.some((one) => one.startsWith("GET /api/v1/audit/"))).toBe(true));
  fireEvent.click(trail.getAllByRole("button", { name: "Close" })[0] as HTMLElement);
  await inPanel("Item Info");
});

test("teeth by T, with the arrow keys, by a group and typed", async () => {
  permissions = mayEdit;
  start("/patients/912/images?document=912002");
  await tree();
  await screen.findByRole("heading", { name: /^Periapical/ });
  fireEvent.keyDown(document.body, { key: "t" });
  const box = await inPanel("Item Info");
  const tooth = (name: string) => box.getByRole("button", { name: `Tooth ${name}` });
  await waitFor(() => expect(document.activeElement).toBe(tooth("14")));
  fireEvent.click(tooth("14"));
  fireEvent.keyDown(tooth("14"), { key: "ArrowLeft" });
  expect(document.activeElement).toBe(tooth("13"));
  fireEvent.keyDown(tooth("13"), { key: "ArrowDown" });
  expect(document.activeElement).toBe(tooth("J"));
  fireEvent.click(tooth("J"));
  const typed = box.getByRole<HTMLInputElement>("textbox", { name: /^Tooth Numbers/ });
  expect(typed.value).toBe("J");
  fireEvent.change(typed, { target: { value: "3-5, x" } });
  fireEvent.blur(typed);
  await box.findByText("X is not a valid tooth number.");
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  expect(saves).toEqual([]);
  fireEvent.change(typed, { target: { value: "3-5" } });
  expect(tooth("4").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(turns()).toEqual([{ ToothNumbers: "3,4,5", Reason: "Teeth" }]));
});

test("what was typed stays when a colleague was faster, and their value stands beside it", async () => {
  permissions = mayEdit;
  start("/patients/912/images?document=912002");
  await tree();
  await screen.findByRole("heading", { name: /^Periapical/ });
  fireEvent.keyDown(document.body, { key: "Enter", altKey: true });
  const box = await inPanel("Item Info");
  const field = () => box.getByRole<HTMLInputElement>("textbox", { name: /^Description/ });
  fireEvent.change(field(), { target: { value: "Mine" } });
  const other = { "If-Match": '"912002-0"' };
  const body = JSON.stringify({ Description: "Theirs", Reason: "ItemInfo" });
  await serve("http://localhost/api/v1/documents/912002", { method: "PUT", body, headers: other });
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await box.findByText("Changed by someone else. Stored now: Theirs");
  await box.findByText(/What you typed is still here/);
  expect(field().value).toBe("Mine");
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(turns().at(-1)).toEqual({ Description: "Mine", Reason: "ItemInfo" }));
  expect(turns()).toHaveLength(2);
});

test("teeth of an image in a slot, and with them those of the slot", async () => {
  permissions = mayAll;
  await openMount();
  await choose(slot(5), /^Teeth/);
  const box = await inPanel("Item Info");
  expect(panel().textContent).toContain("Slot 5 of Full mouth");
  expect(box.queryByRole("combobox", { name: /^Category/ })).toBeNull();
  fireEvent.click(box.getByRole("button", { name: "Tooth 20" }));
  fireEvent.click(box.getByRole("checkbox", { name: /^Also change this slot's teeth/ }));
  await expectNoAxeFaults();
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(turns()).toEqual([{ ToothNumbers: expect.stringContaining("20"), Reason: "Teeth", SlotTeethToo: true }]),
  );
  await holds(5, "20");
});

test("the details of a mount", async () => {
  permissions = mayAll;
  await openMount();
  press("Info");
  const box = await inPanel("Mount Information");
  expect(box.getByText(/only here can the color of a text in the mount be changed/)).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.change(box.getByRole("textbox", { name: "Note" }), { target: { value: "Recall" } });
  fireEvent.click(box.getByRole("checkbox", { name: "Flip on Acquire" }));
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(saves).toEqual([
      { what: "PUT /mounts/912", body: { Note: "Recall", FlipOnAcquire: true, Reason: "MountInfo" } },
    ]),
  );
});

test("an image of the list is dragged into a slot, and the one that was there goes beside the mount", async () => {
  permissions = mayAll;
  await openMount();
  const row = () => item(/Periapical/);
  drag(row(), slot(4), { dropped: false });
  expect(screen.getByText("To slot 4; the image there goes to the unmounted images")).toBeTruthy();
  expect(slot(4).getAttribute("data-over")).toBe("true");
  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.pointerUp(row(), { pointerId: 1, clientX: 60, clientY: 40 });
  fireEvent.click(row());
  expect(screen.queryByText(/^To slot 4/)).toBeNull();
  // Still the mount, and not the image that was dragged.
  expect(screen.getByRole("listbox", { name: "Full mouth" })).toBeTruthy();

  drag(row(), slot(17));
  await holds(17, "Periapical");
  expect(screen.queryByRole("treeitem", { name: /Periapical/ })).toBeNull();
  drag(item(/Bitewing right/), slot(4));
  await holds(4, "Bitewing right");
  const beside = screen.getByRole("region", { name: "Unmounted" });
  await within(beside).findByRole("option", { name: /Full mouth 4/ });
  expect(places()).toEqual([
    { Document: { DocNum: 912002, ETag: expect.any(String) }, MountItemNum: 17, InSlot: null },
    {
      Document: { DocNum: 912001, ETag: expect.any(String) },
      MountItemNum: 4,
      InSlot: { DocNum: 912704, ETag: expect.any(String) },
    },
  ]);
  // A mount isn't dragged into itself.
  drag(item(/Full mouth/), slot(18));
  expect(places()).toHaveLength(2);
});

test("into a slot without a mouse: from the slot's menu, out of a list of what fits", async () => {
  permissions = mayAll;
  await openMount();
  await choose(slot(17), /^Put an image here/);
  const box = await inPanel("Put an image into slot 17");
  expect(isOff(box.getByRole("button", { name: "Put into slot 17" }))).toBe(true);
  expect(box.queryByRole("treeitem", { name: /Consent|Full mouth|Film/ })).toBeNull();
  await expectNoAxeFaults();
  fireEvent.click(box.getByRole("treeitem", { name: /Smile/ }));
  fireEvent.click(box.getByRole("button", { name: "Put into slot 17" }));
  await holds(17, "Smile");
  await waitFor(() => expect(document.activeElement).toBe(slot(17)));
});

test("Delete takes the chosen slot's image and leaves the slot", async () => {
  permissions = mayAll;
  await openMount();
  fireEvent.click(slot(6));
  fireEvent.keyDown(slot(6), { key: "Delete" });
  const words = await pressIn(/^Delete this image from within the mount/, "Delete");
  expect(words).toContain("Slot 6 stays");
  await holds(6, "empty");
  expect(saves.at(-1)?.what).toBe("DELETE /documents/912706");

  // Once more, where nothing is left: that isn't the whole mount.
  fireEvent.keyDown(slot(6), { key: "Delete" });
  await screen.findByText(/^This slot is empty, so nothing was deleted\./);
  expect(screen.queryByRole("dialog", { name: /entire mount/ })).toBeNull();
  press("More for this mount");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Delete/ }));
  await screen.findByRole("heading", { name: /^Delete the entire mount/ });
  expect(saves).toHaveLength(1);
});

test("without the right the entries stay and say what is needed, and the details are to read", async () => {
  permissions = [];
  start("/patients/912/images?document=912001");
  await tree();
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  fireEvent.contextMenu(item(/Bitewing right/));
  for (const name of [/^Move to Patient/, /^Delete/])
    expect(isOff(await screen.findByRole("menuitem", { name }))).toBe(true);
  fireEvent.click(screen.getByRole("menuitem", { name: /^Info/ }));
  const box = await inPanel("Item Info");
  expect(panel().textContent).toContain('To read only. You need the permission "Image Edit".');
  expect(box.queryByRole("button", { name: "Save" })).toBeNull();
  expect(isOff(box.getByRole("button", { name: "Tooth 1" }))).toBe(true);
  fireEvent.keyDown(document.body, { key: "Delete" });
  expect(saves).toEqual([]);
});

test("an image out of the list goes back by Ctrl+Z, with what it had before, and so does the one that was there", async () => {
  permissions = mayAll;
  await openMount();
  press("Expand All");
  drag(item(/Smile/), slot(4));
  await holds(4, "Smile");
  await screen.findByRole("region", { name: "Unmounted" });
  saves.length = 0;
  undo();
  await waitFor(() => expect(item(/Smile/)).toBeTruthy());
  await holds(4, "Full mouth 4");
  expect(saves.map(({ what }) => what)).toEqual([
    "POST /mounts/912/TakeOut",
    "PUT /documents/912003",
    "POST /mounts/912/Place",
    "PUT /documents/912704",
    "PUT /documents/912704",
  ]);
  // Its category is the one it came from, and the teeth of the slot are gone again.
  expect(saves[1]?.body).toEqual({ DocCategory: 103, ToothNumbers: "", Reason: "ItemInfo" });
  fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
  await holds(4, "Smile");
});

test("Ctrl+Z leaves an image out of the list where it is when somebody has changed it since", async () => {
  permissions = mayAll;
  await openMount();
  drag(item(/Periapical/), slot(17));
  await holds(17, "Periapical");
  fireEvent.keyDown(slot(17), { key: "t" });
  const box = await inPanel("Item Info");
  fireEvent.change(box.getByRole("textbox", { name: /^Description/ }), { target: { value: "Molar" } });
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await holds(17, "Molar");
  saves.length = 0;
  undo();
  await screen.findByText(/changed/);
  expect(saves).toEqual([]);
  expect(words(17)).toContain("Molar");
});

const chosenNames = () =>
  within(screen.getByRole("tree"))
    .getAllByRole("treeitem", { selected: true })
    .map((one) => /: ([^,]*)/.exec(one.textContent ?? "")?.[1]);

test("several are chosen with Ctrl and Shift, by the keyboard and by tapping", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912001");
  await tree();
  press("Expand All");
  fireEvent.click(item(/Periapical/), { ctrlKey: true });
  fireEvent.click(item(/Smile/), { ctrlKey: true });
  expect(screen.getByRole("heading", { name: "3 images chosen" })).toBeTruthy();
  expect(chosenNames()).toHaveLength(3);
  await expectNoAxeFaults();
  // On one of them the menu is that of all, on another one its own.
  fireEvent.contextMenu(item(/Periapical/));
  const all = screen.getAllByRole("menuitem").map((one) => one.textContent);
  expect(all).toEqual(["Group into Mount...", "DeleteDel"]);
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  fireEvent.click(item(/Smile/), { ctrlKey: true });
  expect(screen.getByRole("heading", { name: "2 images chosen" })).toBeTruthy();
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(chosenNames()).toHaveLength(1);

  const list = screen.getByRole("tree");
  const first = chosenNames()[0];
  const way = /Periapical/.test(first ?? "") ? "ArrowDown" : "ArrowUp";
  fireEvent.keyDown(list, { key: way, shiftKey: true });
  expect(chosenNames()).toHaveLength(2);
  fireEvent.keyDown(list, { key: way === "ArrowUp" ? "ArrowDown" : "ArrowUp", shiftKey: true });
  expect(chosenNames()).toEqual([first]);
  // Ctrl goes along without choosing, and Space adds.
  fireEvent.keyDown(list, { key: way, ctrlKey: true });
  expect(chosenNames()).toEqual([first]);
  fireEvent.keyDown(list, { key: " ", ctrlKey: true });
  expect(chosenNames()).toHaveLength(2);
  fireEvent.click(item(/Smile/));
  expect(chosenNames()).toEqual(["Smile"]);

  press("Choose several");
  fireEvent.click(item(/Periapical/));
  expect(chosenNames()).toHaveLength(2);
  press("Choose several");
  expect(chosenNames()).toHaveLength(1);
});

const severalChosen = async (...names: RegExp[]) => {
  await tree();
  press("Expand All");
  for (const name of names) fireEvent.click(item(name), { ctrlKey: true });
};

test("several are deleted after one question that names each, and what was refused is named and stays chosen", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912001");
  await severalChosen(/Periapical/, /Smile/);
  instead.set("/api/v1/documents/912002", { status: 409, code: "on_a_sheet" });
  fireEvent.keyDown(screen.getByRole("tree"), { key: "Delete" });
  const words = await pressIn(/^Permanently delete these 3/, "Delete");
  for (const name of [
    '"Bitewing right" of 02/02/2026',
    '"Periapical, cropped and turned" of 03/03/2026',
    '"Smile, front" of',
  ])
    expect(words).toContain(name);
  const left = await screen.findByRole("alert");
  expect(left.textContent).toContain("2 were deleted.");
  expect(left.textContent).toContain('"Periapical, cropped and turned" of 03/03/2026: Not deleted.');
  await waitFor(() => expect(screen.queryByRole("treeitem", { name: /Smile|Bitewing right/ })).toBeNull());
  expect(chosenNames()).toEqual(["Periapical"]);
  expect(saves.map(({ what }) => what).sort()).toEqual(["DELETE /documents/912001", "DELETE /documents/912003"]);
  await expectNoAxeFaults();
  press("Close this message");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("after a delete that is in doubt nothing more is sent, and each that is left is named", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912001");
  await severalChosen(/Periapical/, /Smile/);
  for (const number of [912001, 912002, 912003])
    instead.set(`/api/v1/documents/${number}`, { status: 503, code: "save_in_doubt" });
  press("Delete");
  await pressIn(/^Permanently delete these 3/, "Delete");
  const left = (await screen.findByRole("alert", {}, { timeout: 9000 })).textContent ?? "";
  expect(left).toContain("it may have been deleted: the answer was lost");
  expect(left.match(/nothing was sent after that/g)).toHaveLength(2);
  const deletes = asked.filter((one) => one.startsWith("DELETE"));
  expect([deletes.length, new Set(deletes).size]).toEqual([ASKED, 1]);
  expect(chosenNames()).toHaveLength(3);
});

test("dragged to another category, after a question, and not to a hidden one", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912001");
  await tree();
  drag(item(/Bitewing right/), item(/^Photos/), { dropped: false });
  expect(screen.getByText('To "Photos"')).toBeTruthy();
  expect(item(/^Photos/).getAttribute("data-over")).toBe("true");
  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.pointerUp(document.body, { pointerId: 1 });
  drag(item(/Bitewing right/), item(/^X-rays/));
  drag(item(/Bitewing right/), item(/^Old scans/));
  await screen.findByText("This category is hidden, so nothing new can be filed in it.");
  drag(item(/Bitewing right/), item(/^Photos/));
  const words = await pressIn(/^Move to another category/, "Move");
  expect(words).toContain('"Bitewing right" of 02/02/2026 goes to "Photos".');
  await screen.findByText('Moved to "Photos"');
  expect(saves).toEqual([{ what: "PUT /documents/912001", body: { DocCategory: 103, Reason: "Category" } }]);

  // A mount goes with its images.
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  drag(item(/Full mouth/), item(/^Letters/));
  expect(await pressIn(/^Move to another category/, "Move")).toContain("with its 17 images");
  await waitFor(() =>
    expect(saves[1]).toEqual({ what: "PUT /mounts/912", body: { DocCategory: 105, Reason: "Category" } }),
  );
});

test("single images go into a new mount, in the order that was chosen", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912001");
  await severalChosen(/Periapical/, /Smile/);
  press("Group into Mount...");
  const box = await inPanel("Group into Mount");
  await box.findByRole("img", { name: /^The mount with 3 slots/ });
  await expectNoAxeFaults();
  const order = () =>
    within(box.getByRole("table"))
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.querySelectorAll("td")[1]?.textContent);
  expect(order()).toEqual(["Bitewing right", "Periapical, cropped and turned", "Smile, front"]);
  fireEvent.click(box.getByRole("button", { name: "Move Bitewing right from 1 down" }));
  expect(order()).toEqual(["Periapical, cropped and turned", "Bitewing right", "Smile, front"]);
  expect((document.activeElement as HTMLElement).textContent).toBe("Move Bitewing right from 2 down");
  fireEvent.click(box.getByRole("button", { name: "Group 3 images" }));
  await screen.findByText('Grouped 3 images into "Images"');
  expect(saves).toHaveLength(1);
  const { Slots, ...body } = (saves[0]?.body ?? {}) as { Slots: { DocNum: number }[] };
  expect(Slots.map(({ DocNum }) => DocNum)).toEqual([912002, 912001, 912003]);
  expect(body).toEqual({
    PatNum: 912,
    GridColumns: 2,
    DocCategory: 101,
    DateCreated: "2026-02-02T10:01:00-08:00",
    Description: "Images",
    Unmounted: [],
  });
  await waitFor(() => expect(chosenNames()).toEqual(["Images"]));
  expect(screen.queryByRole("treeitem", { name: /Smile/ })).toBeNull();
});

test("a layout of the practice has its own slots, and what it has no room for stands beside the mount", async () => {
  permissions = mayAll;
  start("/patients/912/images?document=912001");
  await severalChosen(/Periapical/, /Smile/);
  press("Group into Mount...");
  const box = await inPanel("Group into Mount");
  fireEvent.click(box.getByRole("combobox", { name: /^Layout/ }));
  fireEvent.click(await screen.findByRole("option", { name: "Photos, 2 (2 slots)" }));
  await box.findByRole("img", { name: /^The mount with 2 slots/ });
  expect(box.getByText(/^2 images go into the mount, 1 beside it/)).toBeTruthy();
  expect(box.queryByRole("textbox", { name: /^Columns/ })).toBeNull();
  // Somebody else has changed one of them: it is said, and nothing is sent again.
  instead.set("/api/v1/mounts/Group", { status: 412, code: "precondition_failed" });
  fireEvent.click(box.getByRole("button", { name: "Group 3 images" }));
  await box.findByText(/^One of the images was changed meanwhile/);
  expect(asked.filter((one) => one === "POST /api/v1/mounts/Group")).toHaveLength(1);
  instead.clear();
  fireEvent.click(box.getByRole("button", { name: "Group 3 images" }));
  await screen.findByText('Grouped 3 images into "Photos, 2"');
  expect(saves[0]?.body).toMatchObject({
    MountDefNum: 2,
    DocCategory: 103,
    Unmounted: [{ DocNum: expect.any(Number) }],
  });
});

// ---- What the page does by itself --------------------------------------------------------------------------------------------------------

/** Everything is near the view at once. */
const allNear = () =>
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(readonly seen: (entries: { isIntersecting: boolean }[]) => void) {}
      observe() {
        this.seen([{ isIntersecting: true }]);
      }
      disconnect() {}
    },
  );
const thumbnails = () => byItself.filter(({ what }) => what.endsWith("/Thumbnail")).map(({ what }) => what);

test("a small picture that isn't there is made once, and then it is everybody's", async () => {
  allNear();
  start("/patients/912/images");
  await tree();
  fireEvent.click(item(/^Photos/));
  const strip = await screen.findByRole("listbox", { name: "Photos" });
  const lower = () => within(strip).getByRole("option", { name: /^Lower jaw/ });
  await waitFor(() => expect(thumbnails()).toEqual(["PUT /documents/912004/Thumbnail"]));
  expect(atob(String(byItself.find(({ what }) => what.endsWith("/Thumbnail"))?.body.Picture))).toBe("image/jpeg");
  // Its record says that it is turned by 90 degrees, as of a page that was turned in Scan, and so it was drawn.
  const isTurned = ([name, a, b, c]: unknown[]) => name === "setTransform" && a === 0 && Number(b) > 0 && Number(c) < 0;
  expect(drawn.some(isTurned)).toBe(true);
  // It shows as the API gives it back.
  await waitFor(() => expect(lower().querySelector("img")).toBeTruthy());
  expect(asked).toContain("GET /api/v1/documents/912004/Thumbnail");
  // Of a film one is made only when somebody opens it.
  expect(within(strip).getByRole("option", { name: /^Film/ }).textContent).toContain("MP4 file");
});

test("a small picture that the API doesn't take shows nowhere, and its kind stands there", async () => {
  allNear();
  instead.set("/api/v1/documents/912004/Thumbnail", { status: 412, code: "precondition_failed" });
  start("/patients/912/images");
  await tree();
  fireEvent.click(item(/^Photos/));
  const strip = await screen.findByRole("listbox", { name: "Photos" });
  await waitFor(() => expect(asked).toContain("PUT /api/v1/documents/912004/Thumbnail"));
  await waitFor(() => expect(within(strip).getByRole("option", { name: /^Lower jaw/ }).textContent).toMatch(/^Photo/));
  expect(
    within(strip)
      .getByRole("option", { name: /^Lower jaw/ })
      .querySelector("img"),
  ).toBeNull();
});

test("files in the patient's folder come into the list, once for each opening and behind the open page", async () => {
  start("/patients/913/images");
  await tree();
  press("Expand All");
  await waitFor(() => expect(item(/Scan_0042\.png/)).toBeTruthy());
  expect(byItself.filter(({ what }) => what === "POST /documents/Adopt")).toEqual([
    { what: "POST /documents/Adopt", body: { PatNum: 913 } },
  ]);
  expect(asked.indexOf("POST /api/v1/documents/Adopt")).toBeGreaterThan(asked.indexOf("GET /api/v1/imagesmodules/913"));
  // The X-ray among them gets its first brightness and contrast without being opened.
  await waitFor(() => expect(prepared().map(({ docNum }) => docNum)).toEqual([913014]));
});

test("when the folder can't be looked through nobody hears of it", async () => {
  instead.set("/api/v1/documents/Adopt", { status: 409, code: "no_image_category" });
  start("/patients/913/images?document=913001");
  await screen.findByRole("heading", { name: /^Bitewing right/ });
  await waitFor(() => expect(asked).toContain("POST /api/v1/documents/Adopt"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a file that is still in the note is made by who chooses it, and then it shows", async () => {
  start("/patients/912/images?document=912012");
  await screen.findByRole("application");
  expect(saves.map(({ what }) => what)).toEqual(["POST /documents/912012/ConvertNote"]);
});

test("a note with only an address, or one that can't be read, says so", async () => {
  instead.set("/api/v1/documents/912012/ConvertNote", { status: 409, code: "no_note_file" });
  start("/patients/912/images?document=912012");
  await screen.findByRole("heading", { name: "The file of this document isn't here yet" });
  expect(main().textContent).toMatch(
    /practice's own server, choose .* in the Windows app.* Otherwise .* import it here/,
  );
  cleanup();
  instead.set("/api/v1/documents/912012/ConvertNote", {
    status: 422,
    code: "note_unreadable",
    detail: "The note of document #912012 can't be read.",
    references: [{ kind: "Document", num: 912012, text: "document #912012", name: "the film of 9/5/2026" }],
  });
  start("/patients/912/images?document=912012");
  await screen.findByRole("heading", { name: "No file can be made of this document's note" });
  expect(main().textContent).toContain("The note of the film of 9/5/2026 can't be read. The document stays as it is.");
  expect(asked.filter((one) => one.endsWith("/ConvertNote"))).toHaveLength(2);
});

test("a film opens where it begins to play, stops where it ends, and gives its file to nobody", async () => {
  start("/patients/912/images?document=912008");
  const video = (await screen.findByLabelText(/^Film of the bite/, { selector: "video" })) as HTMLVideoElement;
  const play = () => screen.getByRole("button", { name: "Play" });
  expect(isOff(play())).toBe(true);
  Object.defineProperties(video, { duration: { value: 4 }, videoWidth: { value: 96 }, videoHeight: { value: 72 } });
  let at = 0;
  Object.defineProperty(video, "currentTime", { get: () => at, set: (to: number) => (at = to) });
  video.play = async () => void fireEvent.play(video);
  video.pause = () => void fireEvent.pause(video);
  fireEvent.loadedData(video);
  expect(isOff(play())).toBe(false);
  expect(screen.getByText("Plays 0:00 to 0:03")).toBeTruthy();
  expect(screen.getByRole("slider", { name: "Position" }).getAttribute("aria-valuetext")).toBe("0:00 / 0:04");
  // The frame where it begins is the small picture of it, for everybody.
  fireEvent.seeked(video);
  await waitFor(() => expect(thumbnails()).toContain("PUT /documents/912008/Thumbnail"));

  fireEvent.click(play());
  expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  at = 3.2;
  await screen.findByRole("button", { name: "Play" });
  expect(at).toBe(3);
  // From the end it begins anew.
  fireEvent.click(play());
  expect(at).toBe(0);
  press("Forward 1 frame");
  expect(at).toBeCloseTo(0.033);
  press("Half speed");
  expect(video.playbackRate).toBe(0.5);
  // No way around Download, which stands in the log.
  expect(video.controls).toBe(false);
  expect(fireEvent.contextMenu(video)).toBe(false);
  await expectNoAxeFaults();
  fireEvent.error(video);
  await screen.findByRole("heading", { name: "This browser can't play this video" });
});

test("a signature is drawn as it was signed, as long as it is valid", async () => {
  start("/patients/912/images?document=912005");
  const drawing = await screen.findByRole("img", { name: "Signature" });
  expect(drawing.querySelectorAll("polyline")).toHaveLength(2);
  expect(screen.getByText("Signed")).toBeTruthy();
  cleanup();
  start("/patients/912/images?document=912006");
  await screen.findByText("Document or note has changed since it was signed");
  expect(screen.queryByRole("img", { name: "Signature" })).toBeNull();
});

test("M is the magnifier and S the spotlight, and both stay on for the next image", async () => {
  start("/images/912001");
  const button = (name: string) => screen.findByRole("button", { name, pressed: true });
  await screen.findByRole("button", { name: "Magnifier" });
  fireEvent.keyDown(document.body, { key: "m" });
  await button("Magnifier 2x");
  await screen.findByText("Magnifier, 2 times. No spotlight");
  fireEvent.keyDown(document.body, { key: "m" });
  await button("Magnifier 4x");
  fireEvent.keyDown(document.body, { key: "s" });
  await button("Spotlight");
  cleanup();

  start("/patients/912/images?mount=912");
  await button("Magnifier 4x");
  fireEvent.click(await button("Spotlight"));
  fireEvent.keyDown(document.body, { key: "m" });
  await waitFor(() => expect(screen.queryByRole("button", { name: /Magnifier|Spotlight/, pressed: true })).toBeNull());
  await expectNoAxeFaults();
});

// ---- Note and signature ------------------------------------------------------------------------------------------------------------------

const maySign = [{ PermType: "ImageSignatureCreate" }, { PermType: "SignedImageEdit" }];
const signed = () => sent("POST /documents/912001/Sign").concat(sent("POST /documents/912005/Sign"));
const noteIn = (box: ReturnType<typeof within>) => box.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement;
const drawIn = (box: ReturnType<typeof within>) => {
  const place = box.getByRole("img", { name: "Sign here" });
  const at = (clientX: number, clientY: number) => ({ pointerId: 1, button: 0, clientX, clientY });
  fireEvent.pointerDown(place, at(20, 20));
  fireEvent.pointerMove(place, at(60, 40));
  fireEvent.pointerUp(place, at(60, 40));
};
const openNote = async () => {
  await waitFor(async () => {
    fireEvent.doubleClick(await screen.findByRole("region", { name: "Note and signature" }));
    expect(panel()).toBeTruthy();
  });
  await waitFor(() => expect(panel().querySelector("textarea")).toBeTruthy());
  return within(panel());
};

test("a note is written and signed, and the signature shows below the image", async () => {
  permissions = maySign;
  start("/patients/912/images?document=912001");
  const box = await openNote();
  await expectNoAxeFaults();
  fireEvent.change(noteIn(box), { target: { value: "Seen.\nNo change." } });
  drawIn(box);
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(panel()).toBeNull());
  expect(signed()).toEqual([
    {
      Note: "Seen.\r\nNo change.",
      Strokes: [
        [
          [20, 20],
          [60, 40],
        ],
      ],
      BoxWidth: 362,
      BoxHeight: 79,
    },
  ]);
  await screen.findByRole("img", { name: "Signature" });
  expect((screen.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement).value).toContain("No change.");
});

test("a changed note takes the signature away unless one signs again, and Clear does it alone", async () => {
  permissions = maySign;
  start("/patients/912/images?document=912005");
  const box = await openNote();
  await box.findByRole("img", { name: "Signature" });
  expect(box.queryByRole("img", { name: "Sign here" })).toBeNull();
  const before = noteIn(box).value;
  fireEvent.change(noteIn(box), { target: { value: "Another" } });
  await box.findByText("The signature goes when you save, unless you sign again");
  fireEvent.change(noteIn(box), { target: { value: before } });
  await box.findByRole("img", { name: "Signature" });
  fireEvent.click(box.getByRole("button", { name: "Clear" }));
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(signed()).toEqual([{ Clear: true }]));
  await waitFor(() => expect(screen.queryByRole("img", { name: "Signature" })).toBeNull());
});

test("who may not sign reads why, and what a colleague changed meanwhile is never signed unseen", async () => {
  permissions = [{ PermType: "ImageSignatureCreate" }];
  start("/patients/912/images?document=912005");
  fireEvent.doubleClick(await screen.findByRole("region", { name: "Note and signature" }));
  await screen.findAllByText(/You need the permission "Signed Image Edit"/);
  expect(panel()).toBeNull();
  cleanup();

  start("/patients/912/images?document=912001");
  const box = await openNote();
  fireEvent.change(noteIn(box), { target: { value: "Mine" } });
  drawIn(box);
  instead.set("/api/v1/documents/912001/Sign", { status: 412, code: "precondition_failed" });
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await box.findByText(/The note that you typed is still here\./);
  expect(noteIn(box).value).toBe("Mine");
  expect(box.getByRole("status").textContent).toBe("Nothing is signed");
  instead.clear();
});

test("Unassigned captures are at Camera, for who may file, change or delete images", async () => {
  start("/patients/912/images");
  await tree();
  press("Camera");
  const captures = () => screen.getByRole("menuitem", { name: /^Unassigned captures/ });
  expect(isOff(captures())).toBe(true);
  expect(captures().textContent).toMatch(/Image Create/);
  cleanup();
  permissions = [{ PermType: "ImageDelete" }];
  start("/patients/912/images");
  await tree();
  press("Camera");
  await waitFor(() => expect(isOff(captures())).toBe(false));
  fireEvent.click(captures());
  await waitFor(() => expect(location.pathname).toBe("/images/unassigned"));
});

const forms = async () => {
  await waitFor(() => expect(isOff(screen.getByRole("button", { name: "Forms" }))).toBe(false));
  press("Forms");
  const box = await inPlainPanel("Forms");
  await box.findByRole("button", { name: "Medical history.pdf" });
  return box;
};
const sent = (name: string) => saves.filter(({ what }) => what === name).map(({ body }) => body);

/** The server lost the answer, or had a fault while it was at it: what it was asked for may be done. */
const nobodyKnows = [
  { status: 504, code: "save_in_doubt" },
  { status: 500, code: "internal" },
];
const mayCreate = [{ PermType: "ImageCreate" }, { PermType: "ImageEdit" }];

test("a blank form goes into the chosen category, and its details open; Cancel there takes it back", async () => {
  permissions = mayCreate;
  start("/patients/912/images?document=912006");
  await tree();
  const box = await forms();
  expect(panel().textContent).toMatch(/For Sample, P912, born 03\/12\/1985. The form goes into "Letters"/);
  await expectNoAxeFaults();
  fireEvent.click(box.getByRole("button", { name: "Medical history.pdf" }));
  const info = await inPanel("Item Info");
  await info.findByText(/^This form is new\. Save keeps it\. Cancel takes it back/);
  await waitFor(() => expect(location.search).toBe("?document=912900"));
  const [file] = sent("POST /documents/Files");
  const [record] = sent("POST /documents");
  expect(file).toMatchObject({ PatNum: 912, Extension: ".pdf", Origin: "ImagesForm" });
  expect(record).toMatchObject({ PatNum: 912, DocCategory: 105, ImgType: "Document", Origin: "ImagesForm" });
  expect(record?.Sha256).toBe(file?.Sha256);
  await expectNoAxeFaults();

  fireEvent.click(info.getByRole("button", { name: "Cancel" }));
  await screen.findByText("The form was taken back.");
  expect(asked).toContain("DELETE /api/v1/documents/912900");
  await waitFor(() => expect(item(/Referral letter/).getAttribute("aria-selected")).toBe("true"));
  expect(panel()).toBeNull();
});

test("a form whose details are saved stays, also after its audit trail", async () => {
  permissions = mayCreate;
  start("/patients/912/images");
  await tree();
  fireEvent.click((await forms()).getByRole("button", { name: "Medical history.pdf" }));
  const info = await inPanel("Item Info");
  fireEvent.change(info.getByRole("textbox", { name: /^Description/ }), { target: { value: "History, to sign" } });
  fireEvent.click(info.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(panel()).toBeNull());
  await waitFor(() => expect(item(/History, to sign/)).toBeTruthy());
  fireEvent.keyDown(document.body, { key: "Enter", altKey: true });
  fireEvent.click((await inPanel("Item Info")).getByRole("button", { name: "Audit Trail" }));
  const trail = await inPlainPanel("Audit Trail for Document");
  fireEvent.click(trail.getAllByRole("button", { name: "Close" })[0] as HTMLElement);
  fireEvent.click((await inPanel("Item Info")).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(panel()).toBeNull());
  expect(asked.some((one) => one.startsWith("DELETE"))).toBe(false);
});

/** A blank form is there, and its details are open. */
const newForm = async () => {
  fireEvent.click((await forms()).getByRole("button", { name: "Medical history.pdf" }));
  const info = await inPanel("Item Info");
  await info.findByText(/^This form is new\./);
  return info;
};
/** The number of the one that was brought in last. */
const brought = () => Number(new URLSearchParams(location.search).get("document"));
const deletes = () => asked.filter((one) => one.startsWith("DELETE"));
const leavePage = async (answer: "Stay" | "Leave without saving") => {
  press("Camera");
  fireEvent.click(await entry(/^Unassigned captures/));
  await pressIn(/^Leave without saving\?$/, answer);
};

test("who leaves a new form without saving is asked, and then it is taken back once", async () => {
  permissions = [...mayCreate, { PermType: "ImageDelete" }];
  start("/patients/912/images?document=912006");
  await tree();
  await newForm();
  await leavePage("Stay");
  expect(location.pathname).toBe("/patients/912/images");
  expect(deletes()).toEqual([]);
  // Another window's patient isn't taken over meanwhile.
  await selectElsewhere(913);
  expect(location.pathname).toBe("/patients/912/images");
  // Another panel in its place.
  press("Forms");
  await pressIn(/^Leave without saving\?$/, "Leave without saving");
  await screen.findByText("The form was taken back.");
  expect(deletes()).toEqual(["DELETE /api/v1/documents/912900"]);
  await inPlainPanel("Forms");
  await waitFor(() => expect(item(/Referral letter/).getAttribute("aria-selected")).toBe("true"));

  fireEvent.click(await within(panel()).findByRole("button", { name: "Medical history.pdf" }));
  await (await inPanel("Item Info")).findByText(/^This form is new\./);
  await leavePage("Leave without saving");
  await waitFor(() => expect(location.pathname).toBe("/images/unassigned"));
  await waitFor(() => expect(deletes()).toHaveLength(2));
  await screen.findByText("The form was taken back.");
});

test("the audit trail of a new form is no leaving, but who leaves from there takes it back", async () => {
  permissions = [...mayCreate, { PermType: "ImageDelete" }];
  start("/patients/912/images?document=912006");
  await tree();
  const info = await newForm();
  fireEvent.click(info.getByRole("button", { name: "Audit Trail" }));
  const trail = await inPlainPanel("Audit Trail for Document");
  fireEvent.click(trail.getAllByRole("button", { name: "Close" })[0] as HTMLElement);
  const again = await inPanel("Item Info");
  await again.findByText(/^This form is new\./);
  expect(deletes()).toEqual([]);
  fireEvent.click(again.getByRole("button", { name: "Audit Trail" }));
  await inPlainPanel("Audit Trail for Document");
  await leavePage("Leave without saving");
  await waitFor(() => expect(deletes()).toHaveLength(1));
});

test("a new form whose details are being saved, or may be saved, is never deleted, and that is said", async () => {
  permissions = [...mayCreate, { PermType: "ImageDelete" }];
  start("/patients/912/images?document=912006");
  await tree();
  const info = await newForm();
  let answer = () => {};
  instead.set("/api/v1/documents/912900", new Promise((done) => (answer = done)));
  fireEvent.change(info.getByRole("textbox", { name: /^Description/ }), { target: { value: "To sign" } });
  fireEvent.click(info.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(asked).toContain("PUT /api/v1/documents/912900"));
  await leavePage("Leave without saving");
  await screen.findByText(
    'The form "Medical history.pdf" stays among the images of Sample, P912, born 03/12/1985: its details were being saved.',
  );
  answer();
  cleanup();

  permissions = mayCreate;
  start("/patients/912/images?document=912006");
  await tree();
  const other = await newForm();
  instead.set("/api/v1/documents/912901", { status: 504, code: "save_in_doubt" });
  fireEvent.change(other.getByRole("textbox", { name: /^Description/ }), { target: { value: "To sign" } });
  fireEvent.click(other.getByRole("button", { name: "Save" }));
  await other.findByText(/It may have been saved/);
  fireEvent.click(other.getByRole("button", { name: "Cancel" }));
  await pressIn(/^Leave without saving\?$/, "Leave without saving");
  await screen.findByText(/stays among the images of .*: nobody knows whether its details were saved\.$/);
  expect(panel()).toBeNull();
  expect(deletes()).toEqual([]);
});

test("a new form that couldn't be taken back after the page was left: said with its patient and name", async () => {
  permissions = [...mayCreate, { PermType: "ImageDelete" }];
  for (const [refusal, times, words] of [
    [{ status: 503, code: "store_unavailable" }, 1, /^The form "Medical history\.pdf" wasn't taken back\. It is still/],
    [
      { status: 504, code: "save_in_doubt" },
      ASKED,
      /^Nobody knows whether the form "Medical history\.pdf" was taken back/,
    ],
  ] as const) {
    start("/patients/912/images?document=912006");
    await tree();
    await newForm();
    await waitFor(() => expect(brought()).toBeGreaterThanOrEqual(912900));
    const number = brought();
    instead.set(`/api/v1/documents/${number}`, refusal);
    asked.length = 0;
    await leavePage("Leave without saving");
    expect((await screen.findByText(words, {}, { timeout: 9000 })).textContent).toContain(
      "the images of Sample, P912, born 03/12/1985",
    );
    expect(deletes()).toEqual(Array(times).fill(`DELETE /api/v1/documents/${number}`));
    cleanup();
  }
});

test("who signs out, or closes the tab, is asked, and nothing is deleted on the way out", async () => {
  permissions = mayCreate;
  start("/patients/912/images?document=912006");
  await tree();
  await newForm();
  const closing = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(closing);
  expect(closing.defaultPrevented).toBe(true);
  act(() => setSession(null));
  cleanup();
  await new Promise((done) => setTimeout(done, 50));
  expect(deletes()).toEqual([]);
});

test("a form that failed half way goes on with the same file, and who gives up takes the file back", async () => {
  permissions = mayCreate;
  start("/patients/912/images?document=912006");
  await tree();
  const box = await forms();
  instead.set("/api/v1/documents", { status: 503, code: "store_unavailable" });
  fireEvent.click(box.getByRole("button", { name: "Medical history.pdf" }));
  await box.findByText("The form was not added.");
  instead.clear();
  fireEvent.click(box.getByRole("button", { name: "Try again" }));
  const info = await inPanel("Item Info");
  expect(sent("POST /documents/Files")).toHaveLength(1);
  expect(sent("POST /documents")).toHaveLength(1);
  fireEvent.click(info.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(panel()).toBeNull());

  const again = await forms();
  instead.set("/api/v1/documents", { status: 503, code: "store_unavailable" });
  fireEvent.click(again.getByRole("button", { name: "Medical history.pdf" }));
  await again.findByText("The form was not added.");
  const { FileKey } = sent("POST /documents/Files")[1] as { FileKey: string };
  fireEvent.click(again.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(sent("POST /documents/Files/Discard")).toEqual([{ FileKey }]));
});

test.each(nobodyKnows)(
  "when nobody knows whether a form was added, it isn't sent again and its file stays: $code",
  async (answer) => {
    permissions = mayCreate;
    start("/patients/912/images?document=912006");
    await tree();
    const box = await forms();
    instead.set("/api/v1/documents", answer);
    fireEvent.click(box.getByRole("button", { name: "Medical history.pdf" }));
    await box.findByText(/^Nobody knows whether the form was added/);
    expect(box.queryByRole("button", { name: "Try again" })).toBeNull();
    fireEvent.click(box.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(panel()).toBeNull());
    expect(asked.filter((one) => one === "POST /api/v1/documents")).toHaveLength(1);
    expect(sent("POST /documents/Files/Discard")).toEqual([]);
  },
);

test("a form whose upload was lost can be tried again, with the same key", async () => {
  permissions = mayCreate;
  start("/patients/912/images?document=912006");
  await tree();
  const box = await forms();
  instead.set("/api/v1/documents/Files", { status: 504, code: "save_in_doubt" });
  fireEvent.click(box.getByRole("button", { name: "Medical history.pdf" }));
  expect((await box.findByText("The form was not added.")).parentElement?.textContent).toMatch(/trying again is safe/);
  expect(sent("POST /documents")).toEqual([]);
  instead.clear();
  fireEvent.click(box.getByRole("button", { name: "Try again" }));
  await inPanel("Item Info");
  expect(fileKeys).toEqual([fileKeys[0], fileKeys[0]]);
  expect(sent("POST /documents")).toHaveLength(1);
});

// ---- Import ----------------------------------------------------------------------------------------------------------------------------

/** At 8:30 in the evening in the practice, and the day after where the tests run. */
const evening = Date.parse("2026-05-01T20:30:00-07:00");
const fileOf = (name: string, content: string | Uint8Array<ArrayBuffer> = name) =>
  new File([content], name, { lastModified: evening });
/** The head of a JPEG whose camera lay on its side. */
const sideways = new Uint8Array([
  ...[0xff, 0xd8, 0xff, 0xe1, 0, 0x20, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0],
  ...[1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0xff, 0xda, 0, 0],
]);
const mayImport = () => waitFor(() => expect(isOff(screen.getByRole("button", { name: "Import" }))).toBe(false));
const pick = async (...chosen: File[]) => {
  await mayImport();
  press("Import");
  fireEvent.change(document.querySelector("input[type=file]") as Element, { target: { files: chosen } });
};
const lines = () => [...panel().querySelectorAll("li")].map((one) => one.textContent ?? "");
const dropped = (...given: File[]) => ({ dataTransfer: { types: ["Files"], files: given, items: [], dropEffect: "" } });
const closePanel = () => fireEvent.click(within(panel()).getAllByRole("button", { name: "Close" })[0] as HTMLElement);
const startImports = async (address = "/patients/912/images?document=912006") => {
  permissions = mayCreate;
  start(address);
  await tree();
};

test("one file goes into the chosen category at once, with its day, kind and turn, and its details open", async () => {
  await startImports();
  await pick(fileOf("Smile.JPG", sideways));
  const info = await inPanel("Item Info");
  await info.findByText(/^This file is new\. Save keeps it\. Cancel takes it back/);
  expect(sent("POST /documents/Files")[0]).toMatchObject({ PatNum: 912, Extension: ".JPG" });
  const [record] = sent("POST /documents");
  expect(record).toMatchObject({
    PatNum: 912,
    DocCategory: 105,
    ImgType: "Photo",
    DegreesRotated: 90,
    DateCreated: "2026-05-01T20:30:00-07:00",
  });
  for (const name of ["Origin", "PrintHeading", "MountItemNum"]) expect(record).not.toHaveProperty(name);
  await waitFor(() => expect(brought()).toBe(912900));
  fireEvent.click(info.getByRole("button", { name: "Cancel" }));
  await screen.findByText("The file was taken back.");
  await waitFor(() => expect(item(/Referral letter/).getAttribute("aria-selected")).toBe("true"));
});

test("who may not create images can't import or add a form, and it says so", async () => {
  start("/patients/912/images?document=912006");
  await tree();
  await waitFor(() => expect(isOff(screen.getByRole("button", { name: "Import" }))).toBe(true));
  expect(isOff(screen.getByRole("button", { name: "Forms" }))).toBe(true);
  fireEvent.drop(item(/^Forms/), dropped(fileOf("a.pdf")));
  await screen.findAllByText('You need the permission "Image Create".');
  expect(panel()).toBeNull();
});

test("several files: what can't go says why, the category can be changed, and each goes by itself", async () => {
  await startImports();
  const large = fileOf("Film.mp4");
  Object.defineProperty(large, "size", { value: 20_000_001 });
  await pick(
    fileOf("Plan.pdf"),
    fileOf("Empty.pdf", ""),
    large,
    fileOf("Copy of Plan.pdf", "Plan.pdf"),
    fileOf("Left.dcm"),
    fileOf("Notes", "only text"),
    fileOf("Odd.with an ending of more than twenty"),
  );
  const box = await inPlainPanel("Import");
  await box.findByText("Plan.pdf");
  expect(panel().textContent).toMatch(/For Sample, P912, born 03\/12\/1985\. Into "Letters"/);
  expect(lines()[0]).toMatch(/^Plan\.pdfDocument · 1 KB · 05\/01\/2026$/);
  expect(lines()[1]).toMatch(/This file is empty\./);
  expect(lines()[2]).toMatch(/Too large: 20\.0 MB\. The practice takes files of up to 20\.0 MB\./);
  expect(lines()[3]).toMatch(/The same file as "Plan\.pdf"\. It goes in once\./);
  expect(lines()[4]).toMatch(/X-ray ·/);
  expect(lines()[6]).toMatch(/at most 20 letters or digits/);
  expect(sent("POST /documents/Files")).toEqual([]);
  await expectNoAxeFaults();

  fireEvent.click(box.getByRole("combobox", { name: "Category" }));
  fireEvent.click(await screen.findByRole("option", { name: "Forms" }));
  await waitFor(() => expect(panel().textContent).toMatch(/Into "Forms"/));
  fireEvent.click(box.getByRole("button", { name: "Import 3 files" }));
  await box.findByText("3 of 3 are there");
  const records = sent("POST /documents");
  expect(records.map(({ ImgType }) => ImgType)).toEqual(["Document", "Radiograph", "Document"]);
  expect(new Set(records.map(({ DocCategory }) => DocCategory))).toEqual(new Set([101]));
  expect(records[1]).toMatchObject({ PrintHeading: true });
  expect(sent("POST /documents/Files").map(({ Extension }) => Extension)).toEqual([".pdf", ".dcm", ".txt"]);
  expect(lines()[0]).toMatch(/There.*number 912900/);
  await waitFor(() => expect(prepared().map(({ docNum }) => docNum)).toEqual([912901]));
  // The last one is chosen, and the panel stays with what couldn't go.
  await waitFor(() => expect(brought()).toBe(912902));
  await expectNoAxeFaults();
  closePanel();
  await waitFor(() => expect(panel()).toBeNull());
  expect(deletes()).toEqual([]);
  expect(sent("POST /documents/Files/Discard")).toEqual([]);
});

test("of several, each has its details over the panel, and can be taken back by itself", async () => {
  await startImports();
  await pick(fileOf("One.pdf"), fileOf("Two.pdf"));
  const box = await inPlainPanel("Import");
  fireEvent.click(await box.findByRole("button", { name: "Import 2 files" }));
  await box.findByText("2 of 2 are there");
  fireEvent.click(box.getByRole("button", { name: "Info: One.pdf" }));
  const info = await inPanel("Item Info");
  expect(info.queryByText(/is new/)).toBeNull();
  await waitFor(() => expect(brought()).toBe(912900));
  // The audit trail over the details, and back the whole way.
  fireEvent.click(info.getByRole("button", { name: "Audit Trail" }));
  await inPlainPanel("Audit Trail for Document");
  closePanel();
  fireEvent.click((await inPanel("Item Info")).getByRole("button", { name: "Cancel" }));
  const again = await inPlainPanel("Import");
  expect(lines()).toHaveLength(2);

  instead.set("/api/v1/documents/912900", { status: 503, code: "store_unavailable" });
  fireEvent.click(again.getByRole("button", { name: "Take back: One.pdf" }));
  expect(await pressIn(/^Take "One\.pdf" back\?$/, "Take back")).toContain(
    "the images of Sample, P912, born 03/12/1985",
  );
  await again.findByText(/^It wasn't taken back\./);
  instead.clear();
  fireEvent.click(again.getByRole("button", { name: "Take back: One.pdf" }));
  await pressIn(/^Take "One\.pdf" back\?$/, "Take back");
  await again.findByText("1 of 2 are there, 1 taken back");
  expect(lines()[0]).toMatch(/Taken back/);
  expect(asked.filter((one) => one.startsWith("DELETE"))).toHaveLength(2);
  expect(again.queryByRole("button", { name: "Take back: One.pdf" })).toBeNull();
  // It was chosen for its details; now it is the one from before again.
  await waitFor(() => expect(item(/Referral letter/).getAttribute("aria-selected")).toBe("true"));
});

test("one that fails doesn't stop the others; it goes on with the same key, and who gives up is asked", async () => {
  await startImports();
  await pick(fileOf("One.pdf"), fileOf("Two.pdf"));
  const box = await inPlainPanel("Import");
  instead.set("/api/v1/documents", { status: 503, code: "store_unavailable" });
  fireEvent.click(await box.findByRole("button", { name: "Import 2 files" }));
  await box.findByText("0 of 2 are there, 2 failed");
  instead.clear();
  fireEvent.click(box.getByRole("button", { name: "Try again: One.pdf" }));
  await box.findByText("1 of 2 are there, 1 failed");
  expect(sent("POST /documents/Files")).toHaveLength(2);
  expect(sent("POST /documents")).toHaveLength(1);

  closePanel();
  expect(await pressIn(/^Stop importing\?$/, "Stay")).toMatch(/1 file isn't there yet/);
  expect(panel()).toBeTruthy();
  closePanel();
  await pressIn(/^Stop importing\?$/, "Stop importing");
  await waitFor(() => expect(panel()).toBeNull());
  const { FileKey } = sent("POST /documents/Files")[1] as { FileKey: string };
  await waitFor(() => expect(sent("POST /documents/Files/Discard")).toEqual([{ FileKey }]));
  expect(deletes()).toEqual([]);
});

test.each(nobodyKnows)(
  "when nobody knows whether a file is there, it isn't sent again, its file stays, and the next one goes: $code",
  async (answer) => {
    await startImports();
    await pick(fileOf("One.pdf"), fileOf("Two.pdf"));
    const box = await inPlainPanel("Import");
    instead.set("/api/v1/documents", answer);
    fireEvent.click(await box.findByRole("button", { name: "Import 2 files" }));
    await waitFor(() => expect(lines().filter((one) => /Nobody knows whether it is there/.test(one))).toHaveLength(2));
    expect(box.queryByRole("button", { name: /Try/ })).toBeNull();
    closePanel();
    await waitFor(() => expect(panel()).toBeNull());
    expect(asked.filter((one) => one === "POST /api/v1/documents")).toHaveLength(2);
    expect(sent("POST /documents/Files/Discard")).toEqual([]);
  },
);

test("a file whose upload was lost can be tried again with the same key, and only when somebody asks for it", async () => {
  await startImports();
  await pick(fileOf("One.pdf"), fileOf("Two.pdf"));
  const box = await inPlainPanel("Import");
  instead.set("/api/v1/documents/Files", { status: 504, code: "save_in_doubt" });
  fireEvent.click(await box.findByRole("button", { name: "Import 2 files" }));
  await box.findByText("0 of 2 are there, 2 failed");
  expect(lines()[0]).toMatch(/Not known.*It isn't known whether the file arrived\..*trying again is safe/);
  expect(fileKeys).toHaveLength(2);
  expect(sent("POST /documents")).toEqual([]);

  // Then it arrives, but of its record no answer comes: from there on nothing of it goes again.
  instead.clear();
  instead.set("/api/v1/documents", { status: 504, code: "save_in_doubt" });
  fireEvent.click(box.getByRole("button", { name: "Try again: One.pdf" }));
  await box.findByText(/^Nobody knows whether it is there/);
  expect(box.queryByRole("button", { name: "Try again: One.pdf" })).toBeNull();
  expect(fileKeys).toEqual([fileKeys[0], fileKeys[1], fileKeys[0]]);

  // Who gives up: only the file is taken back of which it is known that nothing is recorded.
  closePanel();
  await pressIn(/^Stop importing\?$/, "Stop importing");
  await waitFor(() => expect(sent("POST /documents/Files/Discard")).toEqual([{ FileKey: fileKeys[1] }]));
});

test("who leaves the page while files go is asked; the one on its way stays with its patient, and no other is sent", async () => {
  await startImports();
  await pick(fileOf("One.pdf"), fileOf("Two.pdf"));
  const box = await inPlainPanel("Import");
  let answer = () => {};
  instead.set("/api/v1/documents/Files", new Promise((done) => (answer = done)));
  fireEvent.click(await box.findByRole("button", { name: "Import 2 files" }));
  await waitFor(() => expect(asked).toContain("POST /api/v1/documents/Files"));
  // Another window's patient isn't taken over, and nothing else begins meanwhile.
  await selectElsewhere(913);
  expect(location.pathname).toBe("/patients/912/images");
  fireEvent.drop(item(/^Forms/), dropped(fileOf("Three.pdf")));
  await screen.findByText("Files are still on their way. Wait until they are there.");
  await leavePage("Stay");
  expect(panel()).toBeTruthy();
  await leavePage("Leave without saving");
  await waitFor(() => expect(location.pathname).toBe("/images/unassigned"));
  answer();
  await screen.findByText(
    '"One.pdf" was added to the images of Sample, P912, born 03/12/1985. 1 file after it was not sent.',
  );
  expect(sent("POST /documents").map(({ PatNum }) => PatNum)).toEqual([912]);
  expect(sent("POST /documents/Files")).toHaveLength(1);
});

test("who signs in meanwhile goes on with nothing of it", async () => {
  await startImports();
  await pick(fileOf("One.pdf"), fileOf("Two.pdf"));
  const box = await inPlainPanel("Import");
  let answer = () => {};
  instead.set("/api/v1/documents/Files", new Promise((done) => (answer = done)));
  fireEvent.click(await box.findByRole("button", { name: "Import 2 files" }));
  await waitFor(() => expect(asked).toContain("POST /api/v1/documents/Files"));
  act(() => setSession(null));
  answer();
  await new Promise((done) => setTimeout(done, 100));
  expect(asked.filter((one) => one === "POST /api/v1/documents/Files")).toHaveLength(1);
  expect(sent("POST /documents")).toEqual([]);
});

test("files that are chosen after another patient was selected go to nobody", async () => {
  await startImports();
  await mayImport();
  press("Import");
  const before = document.querySelector("input[type=file]") as Element;
  await selectElsewhere(913);
  await tree();
  for (const input of [before, document.querySelector("input[type=file]") as Element])
    fireEvent.change(input, { target: { files: [fileOf("One.pdf")] } });
  await new Promise((done) => setTimeout(done, 50));
  expect(panel()).toBeNull();
  expect(asked.some((one) => one.includes("/documents/Files"))).toBe(false);
});

test("files are dropped on a category, never on a hidden one, and elsewhere they do nothing", async () => {
  await startImports();
  await mayImport();
  const over = (on: Element) => {
    const event = createEvent.dragOver(on, dropped(fileOf("a.pdf"))) as DragEvent;
    fireEvent(on, event);
    return event.dataTransfer?.dropEffect;
  };
  expect(over(item(/^Old scans \(hidden\)/))).toBe("none");
  expect(over(main())).toBe("none");
  expect(over(item(/^Forms/))).toBe("copy");
  await waitFor(() => expect(item(/^Forms/).getAttribute("data-over")).toBe("true"));
  // The browser would show the file in place of the page.
  expect(fireEvent.drop(main(), dropped(fileOf("a.pdf")))).toBe(false);
  await waitFor(() => expect(item(/^Forms/).getAttribute("data-over")).toBe("false"));
  expect(panel()).toBeNull();

  const entryOf = (file: File, isDirectory: boolean) => ({
    kind: "file",
    getAsFile: () => file,
    webkitGetAsEntry: () => ({ isDirectory }),
  });
  const items = [entryOf(fileOf("Folder", ""), true), entryOf(fileOf("a.pdf"), false)];
  const both = { dataTransfer: { types: ["Files"], files: [], items } };
  fireEvent.drop(item(/^Forms/), both);
  expect(await pressIn(/^Import 2 files\?$/, "Cancel")).toContain('Into "Forms" of Sample, P912, born 03/12/1985');
  expect(panel()).toBeNull();
  fireEvent.drop(item(/^Forms/), both);
  await pressIn(/^Import 2 files\?$/, "Import 2 files");
  const box = await inPlainPanel("Import");
  await box.findByText("A folder can't be imported. Choose the files in it.");
  await box.findByText("1 of 1 is there");
  expect(sent("POST /documents")).toMatchObject([{ DocCategory: 101 }]);
});

test("one file that is dropped asks nothing, and is chosen without its details", async () => {
  await startImports();
  await mayImport();
  fireEvent.drop(item(/^Forms/), dropped(fileOf("a.pdf")));
  await screen.findByText('Imported into "Forms".');
  await waitFor(() => expect(brought()).toBe(912900));
  expect(panel()).toBeNull();
});

const pickForPhotos = async (...chosen: File[]) => {
  await mayImport();
  press("Camera");
  fireEvent.click(await screen.findByRole("menuitem", { name: 'New "Photos, 2" from files...' }));
  fireEvent.change(document.querySelector("input[type=file]") as Element, { target: { files: chosen } });
  return inPlainPanel("Import");
};

test("photos from files go into a new mount, which is made with the first of them and only once", async () => {
  await startImports();
  // The layout for X-rays is none for photos.
  await mayImport();
  press("Camera");
  await screen.findByRole("menuitem", { name: 'New "Photos, 2" from files...' });
  expect(screen.queryByRole("menuitem", { name: /Bitewings, 4/ })).toBeNull();
  fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });

  const box = await pickForPhotos(fileOf("One.jpg"), fileOf("Letter.pdf"), fileOf("Two.jpg"));
  await box.findByText("Only images go into a mount.");
  expect(panel().textContent).toMatch(/Into a new mount "Photos, 2", one in each slot/);
  expect(lines()[0]).toMatch(/slot 1: Smile/);
  expect(lines()[2]).toMatch(/slot 2: Upper occlusal, mirror/);
  await expectNoAxeFaults();
  const go = box.getByRole("button", { name: "Import 2 files" });
  // The practice has set no category for the camera, so somebody chooses one. Nothing is made before that.
  expect(isOff(go)).toBe(true);
  fireEvent.click(box.getByRole("combobox", { name: "Category" }));
  fireEvent.click(await screen.findByRole("option", { name: "Photos" }));
  await waitFor(() => expect(isOff(box.getByRole("button", { name: "Import 2 files" }))).toBe(false));
  expect(sent("POST /mounts/FromDef")).toEqual([]);

  instead.set("/api/v1/mounts/FromDef", { status: 504, code: "save_in_doubt" });
  fireEvent.click(box.getByRole("button", { name: "Import 2 files" }));
  expect((await box.findAllByText(/It isn't known whether the mount was made/)).length).toBe(2);
  expect(sent("POST /documents")).toEqual([]);
  instead.clear();
  fireEvent.click(box.getByRole("button", { name: "Try the 2 that failed again" }));
  await box.findByText("2 of 2 are there");
  const made = sent("POST /mounts/FromDef");
  expect(made).toHaveLength(1);
  expect(made[0]).toMatchObject({ PatNum: 912, MountDefNum: 2, DocCategory: 103 });
  const slots = sent("POST /documents").map((one) => (one as { MountItemNum: number }).MountItemNum);
  expect(slots.map((one) => one % 100)).toEqual([1, 2]);
  const mount = Math.floor((slots[0] ?? 0) / 100);
  await waitFor(() => expect(location.search).toBe(`?mount=${mount}`));
  await screen.findByRole("listbox", { name: "Photos, 2" });
});

test("more photos than the layout has slots: it says so and makes no mount", async () => {
  await startImports();
  const box = await pickForPhotos(fileOf("One.jpg"), fileOf("Two.jpg"), fileOf("Three.jpg"));
  await box.findByText(/^Not enough slots in the mount for the number of files selected\. Free: 2\./, {
    selector: "[role=alert] *, [role=alert]",
  });
  expect(isOff(box.getByRole("button", { name: "Import 3 files" }))).toBe(true);
  expect(sent("POST /mounts/FromDef")).toEqual([]);
});

test("in a mount files go into the free slots, only images, and only when there are enough", async () => {
  await startImports("/patients/912/images?mount=912");
  await screen.findByRole("listbox", { name: "Full mouth" });
  await pick(fileOf("One.jpg"), fileOf("Two.dcm"), fileOf("Three.jpg"));
  const full = await inPlainPanel("Import");
  await full.findByText(/^Not enough slots in the mount for the number of files selected\. Free: 2\./);
  closePanel();
  await waitFor(() => expect(panel()).toBeNull());

  await pick(fileOf("One.jpg"), fileOf("Letter.pdf"), fileOf("Two.dcm"));
  const box = await inPlainPanel("Import");
  await box.findByText("Only images go into a mount.");
  await box.findByText("2 of 2 are there");
  expect(panel().textContent).toMatch(/Into "Full mouth", one in each free slot/);
  expect(box.queryByRole("combobox")).toBeNull();
  expect(sent("POST /documents")).toMatchObject([
    { MountItemNum: 17, DocCategory: 102, ImgType: "Photo" },
    { MountItemNum: 18, DocCategory: 102, ImgType: "Radiograph" },
  ]);
  expect(location.search).toBe("?mount=912");
  fireEvent.click(box.getByRole("button", { name: "Take back: One.jpg" }));
  await pressIn(/^Take "One\.jpg" back\?$/, "Take back");
  await box.findByText("1 of 2 are there, 1 taken back");
});

test("one file goes into the slot that is chosen, and the mount stays as it is", async () => {
  await startImports("/patients/912/images?mount=912");
  const slot = () => screen.findByRole("option", { name: /^Slot 18/ });
  fireEvent.click(await slot());
  await pick(fileOf("One.jpg"));
  await screen.findByText('Imported into slot 18 of "Full mouth".');
  expect(sent("POST /documents")).toMatchObject([{ MountItemNum: 18 }]);
  await waitFor(() => expect(panel()).toBeNull());
  expect((await slot()).getAttribute("aria-selected")).toBe("true");
});

const pasted = (on: Element, ...given: File[]) =>
  fireEvent.paste(on, {
    clipboardData: { types: given.length > 0 ? ["Files"] : ["text/plain"], files: given, items: [] },
  });

test("Ctrl+V: a picture or files, but not for who writes or stands in a panel", async () => {
  await startImports();
  await mayImport();
  pasted(document.body);
  await screen.findByText("No picture or file is on the clipboard.");
  pasted(document.querySelector("header input") as Element, fileOf("image.png"));
  pasted(document.body, fileOf("image.png"));
  const info = await inPanel("Item Info");
  await info.findByText(/^This file is new\./);
  expect(sent("POST /documents/Files")).toMatchObject([{ PatNum: 912, Extension: ".png" }]);
  const [record] = sent("POST /documents");
  expect(record).toMatchObject({ DocCategory: 105, ImgType: "Photo" });
  // A picture has no day of its own.
  expect(Math.abs(Date.parse(String(record?.DateCreated)) - Date.now())).toBeLessThan(120_000);
  pasted(info.getByRole("textbox", { name: /^Description/ }), fileOf("image.png"));
  fireEvent.click(info.getByRole("button", { name: "Cancel" }));
  await screen.findByText("The file was taken back.");
  await waitFor(() => expect(panel()).toBeNull());

  pasted(document.body, fileOf("One.pdf"), fileOf("Two.pdf"));
  const box = await inPlainPanel("Import");
  await box.findByRole("button", { name: "Import 2 files" });
  expect(sent("POST /documents")).toHaveLength(1);
});

test("into a mount a picture goes only into an empty slot that is chosen", async () => {
  await startImports("/patients/912/images?mount=912");
  await mayImport();
  const choose = async (name: RegExp) => fireEvent.click(await screen.findByRole("option", { name }));
  await choose(/^Slot 1,|^Slot 1\b/);
  pasted(document.body, fileOf("image.png"));
  await screen.findByText("Choose an empty slot in the mount first.");
  expect(panel()).toBeNull();
  await choose(/^Slot 18/);
  pasted(document.body, fileOf("image.png"));
  await screen.findByText('Imported into slot 18 of "Full mouth".');
  expect(sent("POST /documents")).toMatchObject([{ MountItemNum: 18, ImgType: "Photo" }]);
});

test("the button Paste: a picture, none, and a browser that doesn't allow it", async () => {
  const clipboard = vi.spyOn(navigator, "clipboard", "get");
  const gives = (read: () => Promise<unknown>) => clipboard.mockReturnValue({ read } as unknown as Clipboard);
  await startImports();
  await mayImport();
  gives(() => Promise.reject(new DOMException("no", "NotAllowedError")));
  press("Paste");
  await screen.findByText(/^The browser doesn't let this page read the clipboard\. Press Ctrl\+V/);
  gives(async () => [{ types: ["text/plain"] }]);
  press("Paste");
  await screen.findByText(/^No picture is on the clipboard\./);

  // Another patient is there when the browser has asked: then it goes to nobody.
  const picture = [{ types: ["text/html", "image/png"], getType: async () => new Blob(["x"], { type: "image/png" }) }];
  let answer = () => {};
  gives(() => new Promise((done) => (answer = () => done(picture))));
  press("Paste");
  await selectElsewhere(913);
  await tree();
  answer();
  await new Promise((done) => setTimeout(done, 50));
  expect(panel()).toBeNull();
  expect(asked.some((one) => one.includes("/documents/Files"))).toBe(false);

  gives(async () => picture);
  await mayImport();
  press("Paste");
  await (await inPanel("Item Info")).findByText(/^This file is new\./);
  expect(sent("POST /documents")).toMatchObject([{ PatNum: 913, ImgType: "Photo" }]);
  clipboard.mockRestore();
});

test("what was copied here is pasted as a copy with its details, and a picture changed elsewhere as a new one", async () => {
  vi.stubGlobal("ClipboardItem", class {});
  const clipboard = vi
    .spyOn(navigator, "clipboard", "get")
    .mockReturnValue({ write: async () => {} } as unknown as Clipboard);
  const copyOf = async (name: string) => {
    press(name);
    await isRead();
    fireEvent.click(await entry(/^Copy(?! without)/));
    await screen.findByText(/^Copied\. It can be pasted into another program, or here as a copy/);
  };
  // As the sheet above writes it.
  const ours = () => new File(["image/png"], "image.png", { type: "image/png" });
  await startImports("/patients/912/images?document=912002");
  await mayImport();
  await copyOf("More for this image");
  pasted(document.body, ours());
  const info = await inPanel("Item Info");
  await info.findByText(/^This copy is new\./);
  expect(sent("POST /documents/Copy")).toEqual([{ DocNum: 912002, PatNum: 912, DocCategory: 102, WithDrawings: true }]);
  fireEvent.click(info.getByRole("button", { name: "Cancel" }));
  await screen.findByText("The copy was taken back.");
  await waitFor(() => expect(panel()).toBeNull());

  // Into the slot that is chosen, and into none that has an image.
  fireEvent.click(item(/Full mouth/));
  fireEvent.click(await screen.findByRole("option", { name: /^Slot 1,/ }));
  pasted(document.body, ours());
  await screen.findByText("Choose an empty slot in the mount first.");
  fireEvent.click(await screen.findByRole("option", { name: /^Slot 18/ }));
  pasted(document.body, ours());
  await screen.findByText("Pasted into slot 18.");
  expect(sent("POST /documents/Copy")[1]).toMatchObject({ DocNum: 912002, MountItemNum: 18 });
  expect(sent("POST /documents")).toEqual([]);

  // A mount becomes another mount. It is chosen.
  await copyOf("More for this mount");
  pasted(document.body, ours());
  await screen.findByText("The mount was pasted.");
  expect(sent("POST /documents/Copy")[2]).toEqual({
    MountNum: 912,
    PatNum: 912,
    DocCategory: 102,
    WithDrawings: true,
  });
  await waitFor(() => expect(location.search).toMatch(/^\?mount=(?!912$)\d+$/));

  fireEvent.click(item(/Periapical/));
  pasted(document.body, fileOf("image.png"));
  await (await inPanel("Item Info")).findByText(/^This file is new\./);
  expect(sent("POST /documents/Copy")).toHaveLength(3);
  clipboard.mockRestore();
});

test("when what the practice takes can't be read, nothing is sent until it can", async () => {
  await startImports();
  instead.set("/api/v1/documents/Store", { status: 503, code: "database_unavailable" });
  await pick(fileOf("One.pdf"));
  const box = await inPlainPanel("Import");
  await box.findByText(/^Nothing was imported\./);
  expect(sent("POST /documents/Files")).toEqual([]);
  instead.clear();
  fireEvent.click(box.getByRole("button", { name: "Retry" }));
  await inPanel("Item Info");
  expect(sent("POST /documents")).toHaveLength(1);
});

test("Find Tasks names the tasks that have the document attached", async () => {
  const task = {
    TaskNum: 502,
    TaskListPath: "Front desk / Insurance",
    Descript: "Ask for the card",
    TaskStatus: "Done",
  };
  const before = taskSearch.Items;
  taskSearch.Items = [{ ...task, DateTimeOriginal: "2026-05-13T23:30:00-07:00", DateTimeEntry: null, Notes: [] }];
  start("/patients/912/images?document=912001");
  await tree();
  fireEvent.contextMenu(item(/Bitewing right/));
  await chooseRead(/^Find Tasks/);
  const box = await inPlainPanel("Find Tasks");
  await box.findByRole("button", { name: "Ask for the card" });
  expect(box.getByText(/Front desk \/ Insurance · 05\/13\/2026/)).toBeTruthy();
  expect(taskSearch.asked).toMatchObject({ TaskNums: [502], IncludeDone: true });
  await expectNoAxeFaults();
  // Back from a task it reads once more: the task may be another one by then.
  fireEvent.click(box.getByRole("button", { name: "Ask for the card" }));
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Find Tasks" })).toBeNull());
  taskSearch.Items = [{ ...task, Descript: "The card is here", DateTimeEntry: null, Notes: [] }];
  closePanel();
  await (await inPlainPanel("Find Tasks")).findByRole("button", { name: "The card is here" });
  taskSearch.Items = before;
  fireEvent.contextMenu(item(/Periapical/));
  await chooseRead(/^Find Tasks/);
  await screen.findByRole("heading", { name: "No task has it attached" });
  cleanup();
  start("/patients/912/images?mount=912");
  fireEvent.contextMenu(await screen.findByRole("option", { name: /^Slot 5/ }));
  await chooseRead(/^Find Tasks/);
  await screen.findByRole("heading", { name: "No task has it attached" });
});

// ---- Draw --------------------------------------------------------------------------------------------------------------------------------

const picture = () => screen.getByRole("application");
/** In pixels of the picture, as nothing has a size here. */
const pointer = (is: "Down" | "Move" | "Up", [clientX, clientY]: [number, number], more = {}) =>
  fireEvent[`pointer${is}`](picture(), { pointerId: 1, button: 0, clientX, clientY, ...more });
const clickOn = (at: [number, number], more = {}) => {
  pointer("Down", at, more);
  pointer("Up", at, more);
};
const dragOver = (from: [number, number], to: [number, number]) => {
  pointer("Down", from);
  pointer("Move", to);
  pointer("Up", to);
};
const openDraw = async (address = "/images/912001") => {
  permissions = mayEdit;
  start(address);
  await screen.findByRole("application", {}, { timeout: 10_000 });
  await waitFor(() => expect(screen.getByRole("button", { name: "Draw" })).toBeTruthy());
  press("Draw");
};
const ofDraw = () => within(screen.getByRole("group", { name: "Draw" }));
const pressDraw = (name: string) => {
  // These come with the line.
  if (/^(Edit Points|Measure|Set Scale)$/.test(name) && !ofDraw().queryByRole("button", { name }))
    fireEvent.click(ofDraw().getByRole("button", { name: "Line" }));
  fireEvent.click(ofDraw().getByRole("button", { name }));
};
const settled = () => act(() => new Promise((done) => setTimeout(done, 50)));
const typeIn = (label: string, value: string) =>
  fireEvent.change(ofDraw().getByLabelText(label), { target: { value } });
const lineWords = (words: string) => waitFor(() => expect(main().textContent).toContain(words));
const strokes = () => saves.filter(({ what }) => what.includes("imagedraws"));

test("Draw, Line: two clicks or one drag, each saved once, goes on from its last point, and can be taken back", async () => {
  await openDraw();
  await lineWords("Drawn on it: 1 line.");
  await expectNoAxeFaults();
  pressDraw("Line");
  clickOn([100, 100]);
  pointer("Move", [200, 100]);
  // It shows while it isn't stored.
  await lineWords("Drawn on it: 2 lines.");
  expect(strokes()).toEqual([]);
  clickOn([300, 100]);
  await waitFor(() => expect(strokes()).toHaveLength(1));
  expect(strokes()[0]).toMatchObject({
    what: "POST /imagedraws",
    body: { DocNum: 912001, DrawType: "Line", DrawingSegment: "100,100;300,100" },
  });
  await waitFor(() => expect(screen.getByRole("main").querySelector("[aria-busy=true]")).toBeNull());
  // From its last point it goes on.
  await act(() => new Promise((done) => setTimeout(done, 50)));
  dragOver([301, 101], [300, 200]);
  await waitFor(() => expect(strokes()).toHaveLength(2));
  expect(strokes()[1]?.what).toMatch(/^PUT /);
  expect(strokes()[1]?.body).toEqual({ DrawingSegment: "100,100;300,100;300,200" });
  await lineWords("Drawn on it: 2 lines.");
  undo();
  await waitFor(() => expect(strokes()[2]?.body).toEqual({ DrawingSegment: "100,100;300,100" }));
  undo();
  await lineWords("Drawn on it: 1 line.");
  // Esc gives up the line, then the tool, then Draw, and then the page.
  clickOn([10, 300]);
  await lineWords("Drawn on it: 2 lines.");
  const esc = () => fireEvent.keyDown(document.body, { key: "Escape" });
  esc();
  await lineWords("Drawn on it: 1 line.");
  expect(ofDraw().getByRole("button", { name: "Line" }).getAttribute("aria-pressed")).toBe("true");
  esc();
  expect(ofDraw().getByRole("button", { name: "Line" }).getAttribute("aria-pressed")).toBe("false");
  esc();
  expect(screen.queryByRole("group", { name: "Draw" })).toBeNull();
  expect(location.pathname).toBe("/images/912001");
});

test("Draw works by the keys alone, and a second finger is a zoom and no line", async () => {
  await openDraw();
  pressDraw("Line");
  const key = (name: string, more = {}) => fireEvent.keyDown(picture(), { key: name, ...more });
  key("Enter");
  for (let i = 0; i < 3; i++) key("ArrowRight", { shiftKey: true });
  key("Enter");
  await waitFor(() => expect(strokes()).toHaveLength(1));
  const numbers = String(strokes()[0]?.body.DrawingSegment).split(/[,;]/).map(Number);
  expect([(numbers[2] ?? 0) - (numbers[0] ?? 0), (numbers[3] ?? 0) - (numbers[1] ?? 0)]).toEqual([30, 0]);
  pointer("Down", [50, 50], { pointerType: "touch" });
  pointer("Down", [90, 90], { pointerType: "touch", pointerId: 2 });
  pointer("Up", [90, 90], { pointerType: "touch", pointerId: 2 });
  pointer("Up", [60, 60], { pointerType: "touch" });
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(strokes()).toHaveLength(1);
});

test("Edit Points moves, adds and removes a point, and the eraser takes a line away but no finding", async () => {
  await openDraw();
  await lineWords("Drawn on it: 1 line.");
  pressDraw("Edit Points");
  dragOver([90, 90], [200, 90]);
  await waitFor(() => expect(strokes()[0]?.body).toEqual({ DrawingSegment: "10,10;200,90" }));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  dragOver([105, 50], [100, 300]);
  await waitFor(() => expect(strokes()[1]?.body).toEqual({ DrawingSegment: "10,10;100,300;200,90" }));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  clickOn([100, 300], { shiftKey: true });
  await waitFor(() => expect(strokes()[2]?.body).toEqual({ DrawingSegment: "10,10;200,90" }));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  pressDraw("Eraser");
  dragOver([300, 300], [105, 50]);
  await waitFor(() => expect(strokes()[3]?.what).toMatch(/^DELETE /));
  await waitFor(() => expect(main().textContent).not.toContain("Drawn on it"));
  expect(main().textContent).toContain("Found by the image analysis");
});

test("Measure tells the length of a line and whose scale it is, and writes it on the image if one wants", async () => {
  await openDraw();
  await lineWords("Drawn on it: 1 line.");
  pressDraw("Measure");
  pointer("Move", [50, 50]);
  const words = await ofDraw().findByText(/, by the image's scale$/);
  const length = words.textContent?.replace(", by the image's scale", "");
  clickOn([50, 50]);
  pointer("Move", [500, 500]);
  pressDraw("Write it here");
  await waitFor(() => expect(strokes()).toHaveLength(1));
  expect(strokes()[0]?.body).toMatchObject({ DrawType: "Text", DrawText: `67,54;${length}`, FontSize: 9 });
});

test("without a line or a scale nothing is measured, and no number is told", async () => {
  await openDraw("/images/912002");
  pressDraw("Measure");
  await ofDraw().findByText("Draw a line before using measure.");
  dragOver([10, 10], [110, 10]);
  await waitFor(() => expect(strokes()).toHaveLength(1));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  pressDraw("Measure");
  await ofDraw().findByText("A scale must be set before using measure.");
  // From a line whose length one knows.
  pressDraw("Set Scale");
  clickOn([50, 10]);
  const words = await ofDraw().findByText(/^The line is [\d.]+ pixels long$/);
  const each = String(Number((Number(/[\d.]+/.exec(words.textContent ?? "")?.[0]) / 20).toPrecision(7)));
  fireEvent.change(ofDraw().getByLabelText("Known length"), { target: { value: "20" } });
  pressDraw("Calculate");
  expect((ofDraw().getByLabelText("Pixels per mm") as HTMLInputElement).value).toBe(each);
  await expectNoAxeFaults();
  pressDraw("Save scale");
  await waitFor(() =>
    expect(strokes()[1]?.body).toEqual({ DocNum: 912002, DrawType: "ScaleValue", DrawingSegment: `${each} 1 mm` }),
  );
  await act(() => new Promise((done) => setTimeout(done, 50)));
  pressDraw("Measure");
  pointer("Move", [50, 10]);
  await ofDraw().findByText("20.0 mm, by the image's scale");
});

test("the first Measure keeps the practice's usual scale with the image, and one that is there by then counts", async () => {
  const usual = { PrefNum: 3, PrefName: "ImagingDefaultScaleValue", ValueString: "10 1 mm" };
  madeUpLists.Prefs.push(usual);
  const withLine = async () => {
    await openDraw("/images/912002");
    pressDraw("Line");
    dragOver([10, 10], [110, 10]);
    await waitFor(() => expect(strokes()).toHaveLength(1));
    await act(() => new Promise((done) => setTimeout(done, 50)));
  };
  const scales = () => strokes().filter(({ body }) => body.DrawType === "ScaleValue");
  try {
    // To look and to turn stores none.
    await withLine();
    expect(scales()).toEqual([]);
    pressDraw("Measure");
    await waitFor(() => expect(scales()).toHaveLength(1));
    expect(scales()[0]?.body).toEqual({ DocNum: 912002, DrawType: "ScaleValue", DrawingSegment: "10 1 mm" });
    pointer("Move", [50, 10]);
    const long = Number.parseFloat((await ofDraw().findByText(/^\d+\.\d mm, by the image's scale$/)).textContent ?? "");
    pressDraw("Measure");
    pressDraw("Measure");
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(scales()).toHaveLength(1);

    // A colleague has set one a moment before, and the page hasn't heard of it.
    cleanup();
    forgetSaves();
    saves.length = 0;
    await withLine();
    await saveAnswer(
      "POST",
      new URL("http://x/api/v1/imagedraws"),
      JSON.stringify({ DocNum: 912002, DrawType: "ScaleValue", DrawingSegment: "20 1 mm" }),
      new Headers(),
    );
    saves.length = 0;
    pressDraw("Measure");
    pointer("Move", [50, 10]);
    await ofDraw().findByText(`${(long / 2).toFixed(1)} mm, by the image's scale`);
    expect(saves).toEqual([]);

    // It can't be kept: one measures all the same, and hears it.
    cleanup();
    forgetSaves();
    await withLine();
    instead.set("/api/v1/imagedraws", { status: 503, code: "save_in_doubt" });
    pressDraw("Measure");
    await ofDraw().findByText(/couldn't be kept with the image/);
    const count = asked.filter((one) => one === "POST /api/v1/imagedraws").length;
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(asked.filter((one) => one === "POST /api/v1/imagedraws")).toHaveLength(count);
    pointer("Move", [50, 10]);
    await ofDraw().findByText(new RegExp(`^${long.toFixed(1)} mm, by the practice's usual scale`));

    // Who may not draw measures with it, and nothing is stored.
    cleanup();
    instead.clear();
    permissions = [];
    start("/images/912002");
    await screen.findByRole("application");
    await lineWords("Drawn on it: 1 line.");
    saves.length = 0;
    press("Draw");
    expect(ofDraw().getByRole("button", { name: "Line" }).getAttribute("aria-disabled")).toBe("true");
    pressDraw("Measure");
    pointer("Move", [50, 10]);
    await ofDraw().findByText(new RegExp(`^${long.toFixed(1)} mm, by the practice's usual scale`));
    expect(saves).toEqual([]);
  } finally {
    madeUpLists.Prefs.splice(madeUpLists.Prefs.indexOf(usual), 1);
  }
}, 30_000);

test("a line that a colleague has moved meanwhile isn't changed or erased, and a lost answer isn't sent again", async () => {
  await openDraw();
  await lineWords("Drawn on it: 1 line.");
  const number = 91_200_102;
  const before = await saveAnswer("GET", new URL(`http://x/api/v1/imagedraws/${number}`), "{}", new Headers());
  await saveAnswer(
    "PUT",
    new URL(`http://x/api/v1/imagedraws/${number}`),
    JSON.stringify({ DrawingSegment: "10,10;90,95" }),
    new Headers({ "If-Match": before?.headers.get("ETag") ?? "" }),
  );
  saves.length = 0;
  pressDraw("Eraser");
  clickOn([50, 50]);
  await screen.findByText(/make your change again/);
  expect(saves).toEqual([]);
  // The line is there again, as the colleague has made it.
  await lineWords("Drawn on it: 1 line.");
  await waitFor(() =>
    expect(main().querySelector("polyline")?.getAttribute("points") ?? "10,10 90,95").toBe("10,10 90,95"),
  );

  instead.set("/api/v1/imagedraws", { status: 502, code: "save_in_doubt" });
  pressDraw("Line");
  dragOver([300, 300], [400, 300]);
  // The page asks, and sends only the very same once more.
  await screen.findByRole("heading", { name: "Save again?" });
  expect(asked.filter((one) => one === "POST /api/v1/imagedraws")).toHaveLength(1);
  instead.clear();
  press("Save again");
  await waitFor(() => expect(strokes()).toHaveLength(1));
  await lineWords("Drawn on it: 2 lines.");
});

test("Draw, Text: written in place, saved once, moved, changed, and erased", async () => {
  await openDraw();
  await lineWords("Drawn on it: 1 line.");
  pressDraw("Text");
  await expectNoAxeFaults();
  clickOn([200, 100]);
  const text = await ofDraw().findByLabelText<HTMLInputElement>("Text");
  expect(document.activeElement).toBe(text);
  await expectNoAxeFaults();
  pressDraw("Save");
  await ofDraw().findByText("Text is required.");
  typeIn("Text", "Watch; this");
  // It shows while it isn't stored, and another click puts it elsewhere.
  await lineWords('the text "Watch; this"');
  clickOn([220, 120]);
  typeIn("Apparent size", "10");
  expect(ofDraw().getByLabelText<HTMLInputElement>("Actual size").value).not.toBe("");
  typeIn("Actual size", "12.5");
  expect(strokes()).toEqual([]);
  // No other tool meanwhile, by which it would be lost.
  expect(ofDraw().queryByRole("button", { name: "Pen" })).toBeNull();
  pressDraw("Save");
  await waitFor(() => expect(strokes()).toHaveLength(1));
  expect(strokes()[0]).toMatchObject({
    what: "POST /imagedraws",
    body: { DocNum: 912001, DrawType: "Text", DrawText: "220,120;Watch; this", FontSize: 12.5 },
  });
  await waitFor(() => expect(ofDraw().queryByRole("form")).toBeNull());
  await settled();
  dragOver([222, 122], [232, 142]);
  await waitFor(() => expect(strokes()).toHaveLength(2));
  expect(strokes()[1]?.body).toEqual({ DrawText: "230,140;Watch; this" });
  await settled();
  // A click on it opens it.
  clickOn([232, 142]);
  typeIn("Text", "Look here");
  fireEvent.click(ofDraw().getByLabelText("Transparent"));
  fireEvent.submit(ofDraw().getByRole("form"));
  await waitFor(() => expect(strokes()).toHaveLength(3));
  expect(strokes()[2]?.body).toMatchObject({ DrawText: "230,140;Look here" });
  expect(Object.keys(strokes()[2]?.body ?? {})).toEqual(["DrawText", "ColorBack"]);
  await waitFor(() => expect(ofDraw().queryByRole("form")).toBeNull());
  await settled();
  undo();
  await lineWords('the text "Watch; this"');
  await settled();
  clickOn([232, 142]);
  pressDraw("Delete");
  await waitFor(() => expect(strokes().at(-1)?.what).toMatch(/^DELETE /));
  await lineWords("Drawn on it: 1 line.");
}, 20_000);

test("a text with masks is moved, colored and erased, and no save ever holds a mask", async () => {
  permissions = mayEdit;
  await write({ DocNum: 912001 }, BOTH_WRITTEN);
  saves.length = 0;
  await openDraw();
  await lineWords(`the text "${BOTH_MASKED}"`);
  pressDraw("Text");
  dragOver([25, 25], [45, 45]);
  await waitFor(() => expect(strokes()).toHaveLength(1));
  expect(strokes()[0]?.body).toEqual({ DrawText: `40,40;${BOTH_WRITTEN}` });
  await settled();
  clickOn([45, 45]);
  const text = await ofDraw().findByLabelText<HTMLInputElement>("Text");
  expect([text.value, text.readOnly]).toEqual([BOTH_MASKED, true]);
  await ofDraw().findByText(/^You may not see all of this text/);
  await expectNoAxeFaults();
  typeIn("From the left", "50");
  typeIn("Actual size", "14");
  expect(text.value).toBe(BOTH_MASKED);
  pressDraw("Save");
  await waitFor(() => expect(strokes()).toHaveLength(2));
  expect(strokes()[1]?.body).toEqual({ DrawText: `50,40;${BOTH_WRITTEN}`, FontSize: 14 });
  await waitFor(() => expect(ofDraw().queryByRole("form")).toBeNull());
  await settled();

  pressDraw("Change Color");
  clickOn([55, 45]);
  await waitFor(() => expect(strokes()).toHaveLength(3));
  expect(Object.keys(strokes()[2]?.body ?? {})).toEqual(["ColorDraw", "ColorBack"]);
  await settled();
  pressDraw("Eraser");
  clickOn([55, 45]);
  await waitFor(() => expect(strokes().at(-1)?.what).toMatch(/^DELETE /));
  await settled();
  undo();
  await waitFor(() => expect(strokes().at(-1)?.what).toBe("POST /imagedraws"));
  expect(strokes().at(-1)?.body.DrawText).toBe(`50,40;${BOTH_WRITTEN}`);
  await lineWords(`the text "${BOTH_MASKED}"`);
  // One that is new shows in its field as it is typed, and on the image with the masks.
  await settled();
  pressDraw("Text");
  clickOn([300, 300]);
  typeIn("Text", "DOB 1/2/1990");
  await lineWords('the text "DOB x/x/xxxx"');
  expect(ofDraw().getByLabelText<HTMLInputElement>("Text").value).toBe("DOB 1/2/1990");
  pressDraw("Save");
  await waitFor(() => expect(strokes().at(-1)?.body.DrawText).toBe("300,300;DOB 1/2/1990"));
  expect(JSON.stringify(saves)).not.toMatch(/xx/);
}, 20_000);

test("a text that isn't saved stays as it was typed, and Esc gives it up", async () => {
  await openDraw();
  await lineWords("Drawn on it: 1 line.");
  pressDraw("Text");
  clickOn([200, 100]);
  typeIn("Text", "Watch this");
  instead.set("/api/v1/imagedraws", { status: 409, code: "on_a_sheet" });
  pressDraw("Save");
  await waitFor(() => expect(asked).toContain("POST /api/v1/imagedraws"));
  await settled();
  expect(ofDraw().getByLabelText<HTMLInputElement>("Text").value).toBe("Watch this");
  instead.clear();
  pressDraw("Save");
  await waitFor(() => expect(strokes()).toHaveLength(1));
  await settled();

  // A colleague changes it while it is open here.
  clickOn([201, 101]);
  typeIn("Text", "Mine");
  const view = (await (await fetch("/api/v1/documents/912001/View")).json()) as { Drawings: Record<string, unknown>[] };
  const number = view.Drawings.find(({ DrawType }) => DrawType === "Text")?.ImageDrawNum;
  const address = new URL(`http://x/api/v1/imagedraws/${number}`);
  const before = await saveAnswer("GET", address, "{}", new Headers());
  const theirs = JSON.stringify({ DrawText: "200,100;Theirs", ColorDraw: -256 });
  await saveAnswer("PUT", address, theirs, new Headers({ "If-Match": before?.headers.get("ETag") ?? "" }));
  saves.length = 0;
  pressDraw("Save");
  await screen.findByText(/make your change again/);
  await settled();
  expect(saves).toEqual([]);
  expect(ofDraw().getByLabelText<HTMLInputElement>("Text").value).toBe("Mine");
  pressDraw("Save");
  await ofDraw().findByText(/^Somebody has changed this text meanwhile/);
  expect(saves).toEqual([]);
  // Their color stays, as nobody has chosen one here.
  pressDraw("Save");
  await waitFor(() => expect(strokes()).toHaveLength(1));
  expect(strokes()[0]?.body).toEqual({ DrawText: "200,100;Mine" });
  await settled();
  clickOn([201, 101]);
  typeIn("Text", "Not this");
  fireEvent.keyDown(ofDraw().getByLabelText("Text"), { key: "Escape" });
  expect(ofDraw().queryByRole("form")).toBeNull();
  await lineWords('the text "Mine"');
});

test("Draw, Pen and Polygon: one way with the button down is one drawing, also by the keys", async () => {
  await openDraw();
  await lineWords("Drawn on it: 1 line.");
  pressDraw("Pen");
  pointer("Down", [200, 200]);
  pointer("Move", [201, 201]);
  pointer("Move", [210, 200]);
  pointer("Move", [220, 210]);
  await lineWords("1 line by hand");
  expect(strokes()).toEqual([]);
  pointer("Up", [221, 210]);
  await waitFor(() => expect(strokes()).toHaveLength(1));
  // What is nearer than three pixels isn't kept.
  expect(strokes()[0]?.body).toMatchObject({ DrawType: "Pen", DrawingSegment: "200,200;210,200;220,210" });
  clickOn([300, 300]);
  await settled();
  expect(strokes()).toHaveLength(1);

  pressDraw("Polygon");
  const key = (name: string, more = {}) => fireEvent.keyDown(picture(), { key: name, ...more });
  key("Enter");
  for (const arrow of ["ArrowRight", "ArrowDown", "ArrowLeft"]) key(arrow, { shiftKey: true });
  await lineWords("1 area");
  key("Enter");
  await waitFor(() => expect(strokes()).toHaveLength(2));
  expect(strokes()[1]?.body.DrawType).toBe("Polygon");
  expect(String(strokes()[1]?.body.DrawingSegment).split(";")).toHaveLength(4);
  await settled();
  // Inside of it one finds it too.
  const [[x = 0, y = 0] = []] = String(strokes()[1]?.body.DrawingSegment)
    .split(";")
    .map((one) => one.split(",").map(Number));
  pressDraw("Change Color");
  await expectNoAxeFaults();
  fireEvent.click(ofDraw().getByRole("button", { name: /^Color/ }));
  const [swatch] = within(await screen.findByRole("dialog")).getAllByRole("button");
  fireEvent.click(swatch as HTMLElement);
  clickOn([x + 5, y + 5]);
  await waitFor(() => expect(strokes()).toHaveLength(3));
  expect(Object.keys(strokes()[2]?.body ?? {})).toEqual(["ColorDraw"]);
  await settled();
  // It has that color by now.
  clickOn([x + 5, y + 5]);
  clickOn([500, 500]);
  await ofDraw().findByText("Nothing is drawn here.");
  expect(strokes()).toHaveLength(3);
});

test("Filter hides what people drew, here and in what goes out, and says so", async () => {
  const happened = watchLeaving();
  permissions = [...mayEdit, { PermType: "ImageExport" }];
  start("/images/912001");
  await screen.findByRole("application");
  press("Draw");
  await lineWords("Drawn on it: 1 line.");
  pressDraw("Filter: hide what people drew");
  await screen.findByText(/^What people drew is hidden here by Filter/);
  await waitFor(() => expect(main().textContent).not.toContain("Drawn on it"));
  // What the image analysis found isn't meant.
  expect(main().textContent).toContain("Found by the image analysis");
  await expectNoAxeFaults();
  drawn.length = 0;
  press("More for this image");
  await chooseRead(/^Export/);
  await screen.findByText(/What people drew isn't in it/);
  expect(happened.some((one) => one.startsWith("file"))).toBe(true);
  expect(drawn.filter(([what]) => what === "stroke")).toEqual([]);
  // Whoever draws sees what is there.
  pressDraw("Eraser");
  await lineWords("Drawn on it: 1 line.");
  expect(screen.queryByText(/^What people drew is hidden/)).toBeNull();
  pressDraw("Filter: hide what people drew");
  fireEvent.click(await screen.findByRole("button", { name: "Show it" }));
  await lineWords("Drawn on it: 1 line.");
  vi.restoreAllMocks();
});

/** With the program link of an image analysis. */
const withLink = async (link: { Enabled?: boolean; atFirst?: string }, run: () => Promise<void>) => {
  const of = (PropertyDesc: string, PropertyValue: string) => ({ ProgramNum: 8, PropertyDesc, PropertyValue });
  Object.assign(madeUpLists, {
    Programs: [{ ProgramNum: 8, ProgName: "Pearl", Enabled: link.Enabled ?? true }],
    ProgramProperties: [of("Text font size", "18"), of("Show made up annotations by default", link.atFirst ?? "true")],
  });
  try {
    await run();
  } finally {
    Object.assign(madeUpLists, { Programs: [], ProgramProperties: [] });
  }
};

test("Other programs: the links that Setup has put on Imaging, and nothing without any", async () => {
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  start("/patients/912/images");
  await tree();
  expect(screen.queryByRole("button", { name: "Other programs" })).toBeNull();
  cleanup();
  const link = (ProgramNum: number, Path: string) => ({ ProgramNum, ProgName: "", Path, Enabled: true });
  const button = (ProgramNum: number, ButtonText: string, ToolBar = "ImagingModule") => ({
    ToolButItemNum: ProgramNum,
    ProgramNum,
    ToolBar,
    ButtonText,
  });
  Object.assign(madeUpLists, {
    Programs: [
      link(21, "https://example.com/p/[PatNum]"),
      link(22, "C:\\made\\up.exe"),
      link(23, "https://example.com"),
    ],
    ToolButItems: [button(21, "Made-up 3D"), button(22, "Made-up viewer"), button(23, "Elsewhere", "ChartModule")],
  });
  try {
    start("/patients/912/images");
    fireEvent.click(await screen.findByRole("button", { name: "Other programs" }, { timeout: 10_000 }));
    const entries = screen.getAllByRole("menuitem").map(({ textContent }) => textContent);
    expect(entries).toEqual([
      expect.stringContaining("Made-up 3D"),
      expect.stringMatching(/Made-up viewer.*Opens only from the Windows app/),
    ]);
    fireEvent.click(screen.getByRole("menuitem", { name: /^Made-up 3D/ }));
    expect(opened).toHaveBeenCalledWith("https://example.com/p/912", "_blank", "noopener,noreferrer");
  } finally {
    Object.assign(madeUpLists, { Programs: [], ToolButItems: [] });
    opened.mockRestore();
  }
});

test("Brightness beside the list and for the chosen slot: saved when the slider is let go, and taken back", async () => {
  permissions = mayEdit;
  start("/patients/912/images?document=912001");
  await tree();
  fireEvent.click(await screen.findByRole("button", { name: "Brightness" }, { timeout: 10_000 }));
  await screen.findByRole("dialog", { name: "Brightness" });
  expect(document.activeElement).toBe(slider("Brightness"));
  const before = slider("Brightness").value;
  await expectNoAxeFaults();
  move("Brightness", 30);
  expect(looks()).toEqual([]);
  await act(async () => void letGo("Brightness"));
  await waitFor(() => expect(looks()).toHaveLength(1));
  expect(looks()[0]).toMatchObject([{ DocNum: 912001 }]);
  // Layers are there too.
  expect(screen.getByRole("button", { name: "Layers" })).toBeTruthy();
  fireEvent.keyDown(slider("Brightness"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  await waitFor(() => expect(looks()).toHaveLength(2));
  press("Brightness");
  await waitFor(() => expect(slider("Brightness").value).toBe(before));
}, 20_000);

test("Brightness on a mount is for the image in the chosen slot, and the mount takes it back", async () => {
  permissions = mayEdit;
  start("/patients/912/images?mount=912");
  await tree();
  const slot = await screen.findByRole("option", { name: /^Slot 7,/ });
  expect(screen.queryByRole("button", { name: "Brightness" })).toBeNull();
  fireEvent.click(slot);
  fireEvent.click(await screen.findByRole("button", { name: "Brightness" }));
  await screen.findByText("The slot shows it when the slider is let go.");
  move("Contrast", 40);
  await act(async () => void letGo("Contrast"));
  await waitFor(() => expect(looks()).toHaveLength(1));
  expect(looks()[0]).toMatchObject([{ DocNum: 912707 }]);
  await waitFor(() => expect(slider("Contrast").value).toBe("40"));
  press("Undo");
  await waitFor(() => expect(looks()).toHaveLength(2));
});

test("the key O shows the image of the chosen slot without what Enhance does, until the next click", async () => {
  vi.stubGlobal("ImageData", class {});
  permissions = mayAll;
  await openMount();
  drag(item(/Periapical/), slot(17));
  await holds(17, "Periapical");
  const isOriginal = (number: number) => within(slot(number)).queryByText("Original") !== null;
  const sent = saves.length;
  pictures.length = 0;
  drawn.length = 0;
  fireEvent.keyDown(slot(17), { key: "o" });
  await new Promise((r) => setTimeout(r, 800));
  console.log(
    "HERE",
    screen.getAllByRole("status").map((one) => one.textContent),
    slot(17).textContent,
    pictures,
  );
  await screen.findByText("Slot 17 without filters. Click to go back.");
  expect(isOriginal(17)).toBe(true);
  expect(pictures).toHaveLength(1);
  expect(pictures[0]).toMatch(/by itself/);
  expect(drawn.some(([name]) => name === "putImageData")).toBe(true);
  await expectNoAxeFaults();
  fireEvent.pointerDown(document.body);
  await waitFor(() => expect(isOriginal(17)).toBe(false));
  within(slot(17)).getByText("Adjusted");
  // The key itself ends it too. An empty slot has none.
  fireEvent.keyDown(slot(17), { key: "o" });
  await waitFor(() => expect(isOriginal(17)).toBe(true));
  fireEvent.keyDown(slot(17), { key: "o" });
  expect(isOriginal(17)).toBe(false);
  fireEvent.click(slot(18));
  fireEvent.keyDown(slot(18), { key: "o" });
  expect(screen.queryByText(/Click to go back/)).toBeNull();
  // One that has no filters shows as it is already, so nothing is asked for.
  pictures.length = 0;
  fireEvent.click(slot(1));
  fireEvent.keyDown(slot(1), { key: "o" });
  await screen.findByText("Slot 1 without filters. Click to go back.");
  expect(pictures).toEqual([]);
  // Another slot ends it.
  fireEvent.keyDown(slot(1), { key: "ArrowRight" });
  await waitFor(() => expect(isOriginal(1)).toBe(false));
  expect(saves).toHaveLength(sent);
}, 20_000);

const watchFolder = async (made: ReturnType<typeof madeUpFolder>, address: string) => {
  vi.stubGlobal("showDirectoryPicker", async () => made.folder);
  permissions = [...mayEdit, { PermType: "ImageCreate" }];
  start(address);
  await tree();
  await waitFor(() => expect(screen.getByRole("button", { name: "Import" }).getAttribute("aria-disabled")).toBeNull());
  press("More ways to import");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Import Automatically/ }));
  const card = within(await screen.findByRole("region", { name: "Import Automatically" }));
  const button = (name: string) => card.getByRole("button", { name });
  return { card, button };
};
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 0]);
const captures = () => saves.filter(({ what }) => what === "POST /documents/Captures").map(({ body }) => body);

test("Import Automatically: a new file of the chosen folder becomes an image of this patient and leaves the folder", async () => {
  const made = madeUpFolder();
  made.put("before.jpg", JPEG);
  const { card, button } = await watchFolder(made, "/patients/912/images?document=912001");
  expect(button("Start").getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
  fireEvent.click(button("Choose folder..."));
  await card.findByText(/with 1 file in it that stays/);
  // Without the browser's leave no file could go out of the folder, so nothing begins.
  made.now.leave = "denied";
  fireEvent.click(button("Start"));
  await card.findByText(/wasn't allowed to change files/);
  made.now.leave = "granted";
  fireEvent.click(button("Start"));
  await card.findByText(/^New files in "Camera" go to Sample, P912, born/);
  made.put("list.txt", "made up");
  made.put("one.jpg", JPEG);
  await card.findByText(/^1 file imported, the last one: "one.jpg"/, {}, { timeout: 10_000 });
  expect([...made.files.keys()]).toEqual(["before.jpg", "list.txt"]);
  expect(card.getByText("list.txt").closest("li")?.textContent).toContain("Only pictures, X-rays and PDFs");
  expect(captures()).toMatchObject([{ PatNum: 912, ImgType: "Photo" }]);
  // It shows, as nobody has chosen another one since.
  await waitFor(() => expect(location.search).toMatch(/document=9129\d\d$/));
  await expectNoAxeFaults();
  fireEvent.click(button("Stop"));
  await card.findByText("Import Automatically was stopped.");
  fireEvent.click(button("Close Import Automatically"));
  expect(screen.queryByRole("region", { name: "Import Automatically" })).toBeNull();
  // The folder is known until one signs out.
  press("More ways to import");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Import Automatically/ }));
  await screen.findByRole("button", { name: "Another folder..." });
}, 30_000);

test("Import Automatically into a mount: the next empty slot, and it ends when Imaging is left", async () => {
  const made = madeUpFolder();
  const { card, button } = await watchFolder(made, "/patients/912/images?mount=912");
  await screen.findByRole("option", { name: /^Slot 17,/ });
  fireEvent.click(button("Choose folder..."));
  await card.findByText(/with 0 files/);
  fireEvent.click(button("Start"));
  await card.findByText(/into the empty slots of "Full mouth"/);
  made.put("one.jpg", JPEG);
  await card.findByText(/the last one: "one.jpg", slot 17 of "Full mouth"/, {}, { timeout: 10_000 });
  expect(captures()).toMatchObject([{ MountNum: 912, MountItemNum: 17 }]);
  expect(captures()[0]).not.toHaveProperty("DegreesRotated");
  made.put("two.jpg", JPEG);
  await card.findByText(/2 files imported, .*slot 18/, {}, { timeout: 10_000 });
  made.put("three.jpg", JPEG);
  await card.findByText(/3 files imported, .*beside its slots/, {}, { timeout: 10_000 });
  expect(captures()[2]).toMatchObject({ MountNum: 912, Extra: true });
  act(() => void window.history.pushState({}, "", "/images/912001"));
  await act(async () => void window.dispatchEvent(new PopStateEvent("popstate")));
  await screen.findByText(/^Import Automatically ended, because another patient was chosen or Imaging was left\./);
  made.put("four.jpg", JPEG);
  await new Promise((done) => setTimeout(done, 3_500));
  expect(made.files.has("four.jpg")).toBe(true);
}, 40_000);

test("with an image analysis every text has the practice's size, and its own stays stored", () =>
  withLink({}, async () => {
    permissions = mayEdit;
    await write({ DocNum: 912001 }, "Watch this");
    saves.length = 0;
    await openDraw();
    await lineWords("Found by the image analysis");
    pressDraw("Text");
    clickOn([25, 25]);
    const size = await ofDraw().findByLabelText<HTMLInputElement>("Actual size");
    await waitFor(() => expect([size.value, size.readOnly]).toEqual(["18", true]));
    typeIn("Text", "Look here");
    pressDraw("Save");
    await waitFor(() => expect(strokes()).toHaveLength(1));
    expect(strokes()[0]?.body).toEqual({ DrawText: "20,20;Look here" });
  }));

test("findings that the practice hides at first are told, and come with one button", () =>
  withLink({ atFirst: "false" }, async () => {
    start("/images/912001");
    await screen.findByRole("application", {}, { timeout: 10_000 });
    await screen.findByText(/^Hidden here by Layers, .*: 1 Crowns\.$/);
    expect(main().textContent).not.toContain("Found by the image analysis");
    press("Show them");
    await lineWords("Found by the image analysis: 1 Crowns.");
    expect(screen.queryByText(/^Hidden here by Layers/)).toBeNull();
  }));

const openLayers = async () => {
  press("Layers");
  return within(await screen.findByRole("dialog", { name: "Layers" }));
};
test("Layers: each kind by itself, for as long as one is here, and what is hidden isn't in what goes out", async () => {
  const happened = watchLeaving();
  permissions = [...mayEdit, { PermType: "ImageExport" }];
  start("/images/912001");
  await screen.findByRole("application", {}, { timeout: 10_000 });
  await lineWords("Found by the image analysis: 1 Crowns.");
  const box = await openLayers();
  expect(document.activeElement).toBe(box.getByLabelText("Show annotations"));
  // For who has no pointer to rest on it.
  expect(box.getByText("Crowns: Made-up crown")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(box.getByLabelText("Crowns (1)"));
  await screen.findByText(/^Hidden here by Layers, .*: 1 Crowns\.$/);
  expect(box.queryByText("Crowns: Made-up crown")).toBeNull();
  fireEvent.keyDown(box.getByLabelText("Show annotations"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Layers" }));
  await waitFor(() => expect(main().textContent).not.toContain("Found by the image analysis"));
  drawn.length = 0;
  press("More for this image");
  await chooseRead(/^Export/);
  await screen.findByText(/Of the image analysis this isn't in it, as Layers hides it: 1 Crowns\./);
  expect(happened.some((one) => one.startsWith("file"))).toBe(true);
  // The line that somebody drew is, and the area isn't.
  expect(drawn.filter(([what]) => what === "stroke")).toHaveLength(1);
  expect(drawn.filter(([what]) => what === "fill")).toEqual([]);

  const again = await openLayers();
  fireEvent.click(again.getByLabelText("Show annotations"));
  expect(again.getByLabelText<HTMLInputElement>("Calculus").disabled).toBe(true);
  press("Show them");
  await lineWords("Found by the image analysis: 1 Crowns.");
  // With none of its findings on the image there is nothing to choose, and how far the analysis is stands below it.
  cleanup();
  start("/images/912002");
  await screen.findByText("Image analysis: No results for this image.", {}, { timeout: 10_000 });
  expect(screen.queryByRole("button", { name: "Layers" })).toBeNull();
  vi.restoreAllMocks();
}, 20_000);

test("a finding says at the pointer what it is, and not while a tool is in use", async () => {
  await openDraw();
  await lineWords("Found by the image analysis");
  const words = () => screen.queryByText("Made-up crown");
  const move = (x: number, y: number) => fireEvent.pointerMove(picture(), { pointerId: 1, clientX: x, clientY: y });
  move(400, 200);
  expect(words()).toBeTruthy();
  move(100, 400);
  expect(words()).toBeNull();
  move(400, 200);
  fireEvent.pointerLeave(picture());
  expect(words()).toBeNull();
  pressDraw("Pen");
  move(400, 200);
  expect(words()).toBeNull();
});

test("Delete annotations: asked first, all of one image, and what people drew stays", async () => {
  permissions = [];
  start("/images/912001");
  await screen.findByRole("application", {}, { timeout: 10_000 });
  await lineWords("Found by the image analysis");
  const deleting = (box: Awaited<ReturnType<typeof openLayers>>) => box.getByRole("button", { name: /^Delete annot/ });
  expect(deleting(await openLayers()).getAttribute("aria-disabled")).toBe("true");
  cleanup();

  permissions = mayEdit;
  start("/images/912001");
  await screen.findByRole("application", {}, { timeout: 10_000 });
  await lineWords("Found by the image analysis");
  fireEvent.click(deleting(await openLayers()));
  const question = await screen.findByRole("dialog", { name: "Delete annotations?" });
  expect(question.textContent).toContain("for the currently selected document?");
  await expectNoAxeFaults();
  expect(saves).toEqual([]);
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(saves.map(({ what }) => what)).toEqual(["DELETE /documents/912001/Analysis"]));
  await waitFor(() => expect(main().textContent).not.toContain("Found by the image analysis"));
  await lineWords("Drawn on it: 1 line.");
  expect(screen.queryByRole("button", { name: "Layers" })).toBeNull();
}, 20_000);

test("on a mount Delete annotations is for the image in the chosen slot", async () => {
  permissions = mayEdit;
  start("/patients/912/images?mount=912");
  await tree();
  await lineWords("Found by the image analysis: 1 Caries - Progressed.");
  const deleting = () => screen.getByRole("button", { name: /^Delete annotations/ });
  await openLayers();
  expect(deleting().getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByText("No image selected.", { selector: "span:not([hidden])" })).toBeTruthy();
  fireEvent.click(screen.getByRole("option", { name: /^Slot 7,/ }));
  await waitFor(() => expect(deleting().getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(deleting());
  const question = await screen.findByRole("dialog", { name: "Delete annotations?" });
  expect(question.textContent).toContain("for the currently selected mount item?");
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(saves.map(({ what }) => what)).toEqual(["DELETE /documents/912707/Analysis"]));
  await waitFor(() => expect(main().textContent).not.toContain("Found by the image analysis"));
});

test("with its program link turned off nothing of the image analysis shows, and nothing tells of it", () =>
  withLink({ Enabled: false }, async () => {
    start("/images/912001");
    await screen.findByRole("application", {}, { timeout: 10_000 });
    await lineWords("Drawn on it: 1 line.");
    await waitFor(() => expect(main().textContent).not.toContain("Found by the image analysis"));
    expect(screen.queryByText(/Hidden here/)).toBeNull();
  }));

test("an image in a slot sends one to the mount, and on the mount a line is the mount's", async () => {
  permissions = mayEdit;
  start("/images/912702");
  await screen.findByText("Image 2 of 16");
  await screen.findByRole("application");
  const button = await screen.findByRole("button", { name: "Draw" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(button);
  await screen.findAllByText(/press The whole mount, and there Draw/);
  cleanup();

  start("/patients/912/images?mount=912");
  await tree();
  await screen.findByRole("option", { name: /^Slot 1,/ });
  press("Draw");
  await expectNoAxeFaults();
  pressDraw("Line");
  dragOver([700, 300], [800, 300]);
  await waitFor(() => expect(strokes()).toHaveLength(1));
  // In the color of the mount.
  expect(strokes()[0]?.body).toEqual({
    MountNum: 912,
    DrawType: "Line",
    ColorDraw: -1,
    DrawingSegment: "700,300;800,300",
  });
  await expectNoAxeFaults();
  await act(() => new Promise((done) => setTimeout(done, 50)));
  pressDraw("Measure");
  pointer("Move", [750, 300]);
  await ofDraw().findByText("10.0 mm, by the mount's scale");
  // A text by the keys: Enter where there is none begins one, in the colors of the mount.
  pressDraw("Text");
  fireEvent.keyDown(screen.getByRole("application"), { key: "Enter" });
  typeIn("Text", "Full series");
  pressDraw("Save");
  await waitFor(() => expect(strokes()).toHaveLength(2));
  expect(strokes()[1]?.body).toMatchObject({ MountNum: 912, DrawType: "Text", ColorDraw: -1, ColorBack: 16_777_215 });
  expect(strokes()[1]?.body.DrawText).toMatch(/^\d+,\d+;Full series$/);
  await settled();
  press("Pan");
  expect(screen.queryByRole("application")).toBeNull();
});

// ---- Edit Layout of one mount ------------------------------------------------------------------------------------------------------------

const layoutSlots = () => within(screen.getByRole("region", { name: "Edit Mount Layout" }));
const toLayout = async () => {
  await tree();
  fireEvent.click(await screen.findByRole("button", { name: "More for this mount" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Edit Layout" }));
  await screen.findByRole("button", { name: /^Text: / });
};
const field = (name: string) => layoutSlots().getByRole("textbox", { name }) as HTMLInputElement;
const typeInto = (name: string, value: string) => {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
};
type Sent = { MountNum: number; Width: number; Items: Record<string, unknown>[] };

test("Edit Layout: slots are moved, added, numbered and deleted, and one Save keeps all of it", async () => {
  permissions = mayEdit;
  start("/patients/912/images?mount=912");
  await toLayout();
  await expectNoAxeFaults();
  const slots = () => layoutSlots().getAllByRole("button", { name: /^Slot \d/ });
  expect(slots()).toHaveLength(18);
  // The list isn't here meanwhile: nobody goes to another image by mistake.
  expect(screen.queryByRole("tree")).toBeNull();

  const first = layoutSlots().getByRole("button", { name: /^Slot 1,.*with an image/ });
  fireEvent.click(first);
  // One that holds an image isn't deleted, and doesn't become a text.
  expect(layoutSlots().getByRole("button", { name: "Delete" }).getAttribute("aria-disabled")).toBe("true");
  expect(field("Text to show").readOnly).toBe(true);
  fireEvent.keyDown(first, { key: "ArrowRight" });
  fireEvent.keyDown(first, { key: "ArrowDown", shiftKey: true });
  expect([field("X").value, field("Y").value]).toEqual(["21", "70"]);
  // After its corner was drawn by the mouse the keys still belong to it.
  const corner = document.querySelector("[data-corner]") as HTMLElement;
  fireEvent.pointerDown(corner, { button: 0, clientX: 0, clientY: 0 });
  first.blur();
  fireEvent.pointerUp(corner);
  expect(document.activeElement).toBe(first);
  typeInto("Width", "0");
  expect(field("Width").getAttribute("aria-invalid")).toBe("true");
  typeInto("Width", "310");
  press("Down (higher #)");
  expect(layoutSlots().getByRole("heading", { name: "Slot 2" })).toBeTruthy();

  press("Add Item");
  expect(layoutSlots().getByRole("heading", { name: "Slot 19" })).toBeTruthy();
  typeInto("Tooth Numbers", "3-5");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(saves).toHaveLength(1));
  const { MountNum, Items } = (saves[0] as { body: unknown }).body as Sent;
  expect([MountNum, Items.length]).toEqual([912, 20]);
  const one = Items.find(({ ItemOrder }) => ItemOrder === 2);
  expect(one).toMatchObject({ Xpos: 21, Ypos: 70, Width: 310 });
  expect(Items.at(-1)).toMatchObject({ ItemOrder: 19, ToothNumbers: "3,4,5" });
  // The mount is back, with its new slot.
  await tree();
  await screen.findByRole("option", { name: /^Slot 19, empty/ });
});

test("Edit Layout: a double click on a text begins with it, and who leaves is asked", async () => {
  // As newer browsers do it: a promise comes back, and the page must not take it for its own clean-up
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => Promise.resolve() as never);
  permissions = mayEdit;
  start("/patients/912/images?mount=912");
  await tree();
  const text = await screen.findByText("Made-up series");
  const sheet = text.parentElement as HTMLElement;
  // There is no size here, so one point of the screen is one of the mount.
  fireEvent.doubleClick(sheet, { clientX: 1000, clientY: 790 });
  expect(screen.queryByRole("region", { name: "Edit Mount Layout" })).toBeNull();
  fireEvent.doubleClick(sheet, { clientX: 30, clientY: 790 });
  await screen.findByRole("heading", { name: "Text" });
  expect(field("Text to show").value).toBe("Made-up series");

  press("Add Field");
  fireEvent.click(await screen.findByRole("menuitem", { name: /\[NameFL\]/ }));
  expect(field("Text to show").value).toBe("Made-up series[NameFL]");
  typeInto("Font Size", "");
  press("Save");
  await layoutSlots().findByText("Please enter a font size.");
  expect(saves).toEqual([]);
  typeInto("Font Size", "24.5");
  // The birth date is not to be seen, so it can't be had filled in either.
  press("Add Field");
  fireEvent.click(await screen.findByRole("menuitem", { name: /\[Birthdate\]/ }));
  press("Save");
  expect((await layoutSlots().findAllByText(/names the birth date, which you may not see/)).length).toBeGreaterThan(0);
  expect(saves).toEqual([]);
  typeInto("Text to show", "Series of [MountDate]");

  press("Cancel");
  await pressIn(/^Leave without saving\?$/, "Stay");
  expect(screen.getByRole("region", { name: "Edit Mount Layout" })).toBeTruthy();
  press("Save");
  await waitFor(() => expect(saves).toHaveLength(1));
  const { Items } = (saves[0] as { body: unknown }).body as Sent;
  expect(Items.find(({ MountItemNum }) => MountItemNum === 40)).toMatchObject({
    ...{ ItemOrder: 0, TextShowing: "Series of [MountDate]", FontSize: 24.5 },
  });
  vi.restoreAllMocks();
});

test("Edit Layout: a new order by clicks, and a mount that somebody else has changed meanwhile isn't saved over", async () => {
  permissions = mayEdit;
  start("/patients/912/images?mount=912");
  await toLayout();
  press("Reorder All");
  await pressIn(/^Reorder all/, "Reorder All");
  await layoutSlots().findByText(/number 1 of 18/);
  for (const at of [17, 16])
    fireEvent.click(layoutSlots().getAllByRole("button", { name: /^Slot/ })[at] as HTMLElement);
  await layoutSlots().findByText(/number 3 of 18/);
  press("Stop");
  instead.set("/api/v1/mounts/Save", { status: 412, code: "precondition_failed" });
  press("Save");
  await layoutSlots().findByText(/Somebody has changed this mount meanwhile, so nothing was saved/);
  instead.clear();
  press("Save");
  await waitFor(() => expect(saves).toHaveLength(1));
  const { Items } = (saves[0] as { body: unknown }).body as Sent;
  const numbered = Items.filter(({ ItemOrder }) => Number(ItemOrder) > 0).map(({ MountItemNum }) => MountItemNum);
  expect(numbered).toEqual([18, 17, ...Array.from({ length: 16 }, (_, index) => index + 1)]);
});

test("Edit Layout: from the mount's details, and not without the right", async () => {
  start("/patients/912/images?mount=912");
  await tree();
  fireEvent.click(await screen.findByRole("button", { name: "Info" }));
  const button = await screen.findByRole("button", { name: "Edit Layout" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  cleanup();
  permissions = mayEdit;
  start("/patients/912/images?mount=912");
  await tree();
  fireEvent.click(await screen.findByRole("button", { name: "Info" }));
  fireEvent.click(await screen.findByRole("button", { name: "Edit Layout" }));
  await screen.findByRole("region", { name: "Edit Mount Layout" });
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Mount Information" })).toBeNull());
  press("Cancel");
  await tree();
});

test("Edit Layout: a text with a birth date is masked for who may not see one, and stays as it is stored", async () => {
  permissions = mayEdit;
  start("/patients/912/images?mount=912");
  await toLayout();
  fireEvent.click(layoutSlots().getByRole("button", { name: /^Text: / }));
  typeInto("Text to show", "DOB 3/17/1984");
  press("Save");
  await waitFor(() => expect(saves).toHaveLength(1));
  await toLayout();
  fireEvent.click(layoutSlots().getByRole("button", { name: "Text: DOB x/xx/xxxx" }));
  expect([field("Text to show").value, field("Text to show").readOnly]).toEqual(["DOB x/xx/xxxx", true]);
  expect(layoutSlots().getByRole("button", { name: "Add Field" }).getAttribute("aria-disabled")).toBe("true");
  typeInto("X", "40");
  press("Save");
  await waitFor(() => expect(saves).toHaveLength(2));
  const { Items } = (saves[1] as { body: unknown }).body as Sent;
  expect(Items.find(({ ItemOrder }) => ItemOrder === 0)).toMatchObject({ Xpos: 40, TextShowing: "DOB 3/17/1984" });
});
