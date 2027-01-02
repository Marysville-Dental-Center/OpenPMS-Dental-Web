// SPDX-License-Identifier: AGPL-3.0-or-later
// A scanner that isn't one, for the made-up web server (dev/world.mjs): it gives a page every second, drawn. The first one has three in its feeder;
// the second has an empty one. The answers are those of docs/web-server.md, "Scanners and printers in the network".
import { needs, refuse } from "../../../../../dev/world.mjs";
import { imagesAnswer, savesOf } from "../../made-up/images.mjs";

const press = (text, within = "document") =>
  `(() => { const one = [...${within}.querySelectorAll("button")].find((one) => one.textContent.trim() === ${JSON.stringify(text)} && one.getAttribute("aria-disabled") !== "true" && !one.disabled); one?.click(); return Boolean(one); })()`;
export const opened = [
  {
    name: "Scan",
    address: "/patients/912/images",
    steps: [
      press("Scan"),
      press("Start", `(document.querySelector("[data-panel]") ?? document.body)`),
      `document.querySelectorAll("[data-panel] li img").length === 3`,
      `/^File 3 pages/.test(document.querySelector("[data-panel] [data-foot] button")?.textContent)`,
    ],
  },
];

const colors = (...Resolutions) => ["BlackAndWhite", "Gray", "Color"].map((Color) => ({ Color, Resolutions }));
const way = (Source, IsBothSides = false) => ({ Source, IsBothSides, Colors: colors(150, 200, 300, 600) });
const scanners = [
  { Id: "front", Name: "Front desk", IsEncrypted: true, FirstFor: ["FRONT-1"] },
  { Id: "office", Name: "Office", IsEncrypted: false, FirstFor: [] },
];
const sources = {
  front: [way("Glass"), way("Feeder"), way("Feeder", true)],
  office: [{ Source: "Feeder", IsBothSides: false, Colors: colors(200) }],
};

/** `pause`: between two pages, in milliseconds. */
export function begin(world, { pause = 1000 } = {}) {
  /** One for each session. */
  const scans = new Map();
  let last = 0;
  const shown = ({ ScanId, pages, Is, Reason, Title, DocNum }) => ({
    ...{ ScanId, Pages: pages, Is },
    ...(Reason && { Reason, Title }),
    ...(DocNum && { DocNum }),
  });
  const tell = (scan) => {
    for (const stream of scan.session.streams ?? [])
      stream.write(`event: scan\ndata: ${JSON.stringify(shown(scan))}\n\n`);
  };
  const run = (scan, left) => {
    scan.timer = setTimeout(() => {
      if (left === 0) scan.Is = "Done";
      else scan.pages += 1;
      tell(scan);
      if (left > 0) run(scan, left - 1);
    }, pause);
  };
  const ways = {
    "GET ": (scan) => shown(scan),
    "POST /stop": (scan) => {
      clearTimeout(scan.timer);
      if (scan.Is === "Running") Object.assign(scan, { Is: "Stopped", Reason: "Cancelled", Title: "It was stopped" });
    },
    "DELETE ": (scan) => {
      clearTimeout(scan.timer);
      scans.delete(scan.session.id);
    },
    "POST /file": async (scan, asked) => {
      const { PatNum, DocCategory, Description, ImgType = "Document", Pages } = asked.given;
      const wanted = JSON.stringify(asked.given);
      if (scan.DocNum && scan.wanted === wanted) return { DocNum: scan.DocNum };
      if (scan.Is === "Running") throw refuse(409, "scan_at_work", "The pages are still being scanned or filed.");
      const [one, ...others] = Pages;
      if (!one || [...Pages].some(({ Number: number }) => number < 1 || number > scan.pages))
        throw refuse(422, "bad_pages", "There is no such page.");
      if (ImgType !== "Document" && others.length > 0)
        throw refuse(422, "bad_pages", "A radiograph or a photo is one page.");
      const made = await savesOf(world)["POST /documents"]({
        ...asked,
        answer: { setHeader: () => {} },
        given: {
          ...{ PatNum, DocCategory, Description, ImgType },
          FileName: others.length > 0 ? "scan.pdf" : "scan.jpg",
          ...(others.length === 0 && one.Turned && { DegreesRotated: one.Turned }),
          ...(ImgType === "Radiograph" && { PrintHeading: true }),
        },
      });
      Object.assign(scan, { Is: "Filed", DocNum: made.DocNum, wanted, pages: 0 });
      return { DocNum: made.DocNum };
    },
  };
  return async ({ method, path, session, ...asked }) => {
    const of = { ...asked, method, path, session };
    if (method === "GET" && path === "/app/scanners") return { body: { Scanners: scanners } };
    const device = /^\/app\/scanners\/(\w+)(\/scan)?$/.exec(path);
    if (device) {
      needs(session, "ImageCreate");
      const [, id, isScan] = device;
      if (!sources[id]) throw refuse(404, "no_such_scanner", "This scanner isn't on the list.");
      if (!isScan) return { body: { Sources: sources[id] } };
      const own = scans.get(session.id);
      if (own && own.Is !== "Filed" && (own.ScanId !== of.given.ScanId || own.Is === "Running"))
        throw refuse(409, "scan_open", "There are pages that aren't filed yet.", { ScanId: own.ScanId });
      last += 1;
      const scan = own?.ScanId === of.given.ScanId && own ? own : { ScanId: `made-up-${last}`, session, pages: 0 };
      scans.set(session.id, scan);
      Object.assign(scan, { Is: "Running", Reason: undefined, Title: undefined });
      if (id === "office")
        Object.assign(scan, { Is: "Stopped", Reason: "FeederEmpty", Title: "There is no paper in the feeder." });
      else run(scan, of.given.Source === "Glass" ? 1 : 3);
      return { body: { ScanId: scan.ScanId } };
    }
    const found = /^\/app\/scans\/([\w-]+)(\/\w+)?(?:\/(\d+))?$/.exec(path);
    if (!found) return undefined;
    const scan = scans.get(session.id);
    if (scan?.ScanId !== found[1]) throw refuse(404, "no_such_scan", "These pages aren't here any more.");
    if (found[2] === "/pages") {
      if (Number(found[3]) > scan.pages) throw refuse(404, "no_such_scan", "These pages aren't here any more.");
      const { bytes, type } = imagesAnswer(
        "GET",
        new URL(`http://x/app/images/${912_000 + Number(found[3])}/Small?Longest=480`),
        world.patients,
      );
      return { bytes, type };
    }
    return { body: await ways[`${method} ${found[2] ?? ""}`](scan, of) };
  };
}
