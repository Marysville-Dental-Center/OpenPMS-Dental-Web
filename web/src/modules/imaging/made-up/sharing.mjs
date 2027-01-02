// SPDX-License-Identifier: AGPL-3.0-or-later
// Before and afters for the made-up web server and the tests: drawings of a smile with a chipped front tooth and its repair, never a photo. The
// frames are worked out as in the specification, so what shows is what a server would draw.

/** What the made-up world needs of the real page's sums (sharing/frame.ts), for a picture of 1600 by 1200. */
const SIZE = { PixelWidth: 1600, PixelHeight: 1200 };
const straight = { X: 0.5, Y: 0.5, Width: 1, Degrees: 0, IsFlipped: false };

/** How each picture was taken: the mouth moved, turned, made smaller and perhaps seen in a mirror. */
const taken = {
  801: { x: 40, y: -30, deg: 7, zoom: 0.78, flip: true, isBefore: true },
  802: { x: 0, y: 0, deg: 0, zoom: 1, flip: false },
  803: { x: -30, y: 20, deg: -5, zoom: 0.9, flip: false, isBefore: true, lean: 9 },
  804: { x: 0, y: 0, deg: 0, zoom: 1, flip: false, lean: 9 },
  805: { x: -60, y: 20, deg: -12, zoom: 0.8, flip: false, isBefore: true, lean: -20 },
};

/** Any other image of the made-up world stands for one of the smiles here, so that two of one's own choice can be tried as well. */
const howOf = (docNum) => taken[docNum] ?? (docNum > 100_000 ? taken[docNum % 2 ? 801 : 802] : undefined);

const tooth = (x, w, h, isChipped) =>
  `<path d="M${x + 8} 470Q${x + w / 2} 436 ${x + w - 8} 470L${x + w - 2} ${isChipped ? 470 + h * 0.5 : 470 + h - 16}${isChipped ? `L${x + w * 0.6} ${470 + h * 0.74}L${x + w * 0.45} ${470 + h}` : `Q${x + w - 4} ${470 + h} ${x + w - 20} ${470 + h}`}L${x + 18} ${470 + h}Q${x + 3} ${470 + h} ${x + 2} ${470 + h - 16}Z" fill="#f3ead6" stroke="#a8977c" stroke-width="3"/>`;
const widths = [96, 110, 120, 138, 162, 160, 134, 122, 106, 98];
const heights = [130, 176, 226, 220, 268, 266, 224, 230, 172, 126];
function mouth({ isBefore = false, lean = 0 }) {
  let x = 800 - widths.reduce((sum, one) => sum + one, 0) / 2;
  const teeth = widths.map((w, at) => {
    const made = tooth(x, w, heights[at], isBefore && at === 5);
    x += w;
    return made;
  });
  return `<g transform="translate(800 600) skewY(${lean}) scale(${lean ? 0.78 : 1} 1) translate(-800 -600)"><circle cx="330" cy="250" r="9" fill="#a8765a"/><circle cx="1240" cy="1010" r="7" fill="#a8765a"/>
    <path d="M220 610C430 380 660 330 800 396C940 330 1170 380 1390 610C1210 910 980 1010 800 1010C620 1010 400 900 220 610Z" fill="#c9776f"/>
    <path d="M316 610C500 470 680 446 800 460C920 446 1100 470 1284 610C1130 820 950 880 800 880C650 880 480 810 316 610Z" fill="#4a1f22"/>
    <path d="M340 590Q800 380 1260 590L1240 530Q800 400 360 530Z" fill="#dd8f8c"/><clipPath id="m"><path d="M316 610C500 470 680 446 800 460C920 446 1100 470 1284 610C1130 820 950 880 800 880C650 880 480 810 316 610Z"/></clipPath><g clip-path="url(#m)">${teeth.join("")}</g></g>`;
}

/** The whole picture, or what lies in `frame`, as SVG: an `img` shows it as it would a JPEG. */
export function drawnSide(docNum, { frame, longest = 1280 } = {}) {
  const how = howOf(docNum);
  if (!how) return undefined;
  const picture = `<rect width="1600" height="1200" fill="${how.isBefore ? "#d3a989" : "#e6bd9f"}"/>
    <g transform="translate(${800 + how.x} ${600 + how.y}) rotate(${how.deg}) scale(${how.flip ? -how.zoom : how.zoom} ${how.zoom}) translate(-800 -600)">${mouth(how)}</g>`;
  const aspect = frame?.[0] ?? 4 / 3;
  const width = aspect >= 1 ? longest : longest * aspect;
  const size = `width="${width}" height="${width / aspect}"`;
  const clip = `<clipPath id="p"><path d="M0 0H1600V1200H0Z"/></clipPath>`;
  if (!frame)
    return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 1600 1200">${clip}<g clip-path="url(#p)">${picture}</g></svg>`;
  const [, X, Y, Width, Degrees, isFlipped] = frame;
  const k = 1000 / (Width * 1600);
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="-500 ${-500 / aspect} 1000 ${1000 / aspect}"><rect x="-500" y="-1000" width="1000" height="2000"/>${clip}
    <g transform="scale(${isFlipped ? -k : k} ${k}) rotate(${-Degrees}) translate(${-X * 1600} ${-Y * 1200})"><g clip-path="url(#p)">${picture}</g></g></svg>`;
}

/** Lies over the picture of after as the two belong together: the way back of how it was taken. */
function laidOn({ x, y, deg, zoom, flip }, width) {
  return { X: (800 + x) / 1600, Y: (600 + y) / 1200, Width: width * zoom, Degrees: deg, IsFlipped: flip };
}
/** The same, but only the tooth that was repaired, which stands 80 points beside the middle. */
function closeOn(how, width) {
  const turn = (how.deg * Math.PI) / 180;
  const along = (how.flip ? -80 : 80) * how.zoom;
  return laidOn({ ...how, x: how.x + along * Math.cos(turn), y: how.y + along * Math.sin(turn) }, width);
}
const side = (DocNum, Label, DateCreated, frame) => ({ DocNum, Label, DateCreated, ...SIZE, ...frame, Unfilled: 0 });
const NOV = "2026-11-03T09:10:00-08:00";
const DEC = "2026-12-15T14:20:00-08:00";

export function comparison(ComparisonNum, PatNum, [before, after], more = {}) {
  const width = 0.84;
  return {
    ComparisonNum,
    Version: `v${ComparisonNum}`,
    PatNum,
    State: "Ready",
    ProcNums: [5001],
    Title: "Your upper front tooth",
    View: null,
    Caption: null,
    ShowsDates: true,
    StartAt: 68,
    AspectRatio: 1.5,
    Before: side(before, "Before", NOV, laidOn(howOf(before), width)),
    After: side(after, "After", DEC, { ...straight, Width: width }),
    LinedUpBy: "Server",
    IsSure: true,
    Fits: "All",
    Agreeing: 12,
    Compared: 12,
    ...more,
  };
}

/** Patient 912 has two views that are ready and one to look at; the others have none. */
export function beginSharing(patients) {
  const has = patients.some((one) => one.PatNum === 912);
  let comparisons = has
    ? [
        comparison(41, 912, [801, 802], { SetNum: 9, View: "Front" }),
        comparison(42, 912, [803, 804], {
          SetNum: 9,
          View: "Right side",
          Title: "Your upper front tooth, from the right",
        }),
        comparison(43, 912, [805, 802], {
          State: "ToLookAt",
          IsSure: false,
          Fits: undefined,
          Agreeing: 3,
          Reason: "another_angle",
        }),
      ]
    : [];
  let shares = [];
  let last = { share: 70, comparison: 60, version: 1 };
  const next = (name) => {
    last = { ...last, [name]: last[name] + 1 };
    return last[name];
  };
  const one = (number) => comparisons.find((each) => each.ComparisonNum === number);

  /** As `ComparisonSave` has it. */
  function keep(PatNum, { ComparisonNum, Before, After, ...rest }) {
    const old = one(ComparisonNum) ?? comparison(next("comparison"), PatNum, [Before.DocNum, After.DocNum]);
    const sideOf = (given) => {
      const from = [old.Before, old.After].find((each) => each.DocNum === given.DocNum);
      return { ...from, ...given.Frame, Label: given.Label ?? from.Label };
    };
    const now = {
      ...old,
      ...rest,
      State: "Made",
      Version: `v${next("version")}`,
      Before: sideOf(Before),
      After: sideOf(After),
      Proposed: old.Proposed ?? { AspectRatio: old.AspectRatio, Before: old.Before, After: old.After },
    };
    delete now.Reason;
    comparisons = one(now.ComparisonNum)
      ? comparisons.map((each) => (each.ComparisonNum === now.ComparisonNum ? now : each))
      : [now, ...comparisons];
    return now;
  }

  return {
    /** The parts of getImagesModule that it has; undefined for any other. */
    parts(PatNum, query) {
      const wanted = query.get("Parts")?.split(",") ?? [];
      if (wanted.includes("Shares"))
        return {
          Shares: shares.filter((each) => each.PatNum === PatNum),
          Comparisons: comparisons.filter((each) => each.PatNum === PatNum),
          PortalReaders: [{ PatNum, CanSignIn: true, NoticeBy: "Email" }],
        };
      if (!wanted.includes("Comparison")) return undefined;
      const two = query.get("CompareDocNums")?.split(",").map(Number);
      if (!two) {
        const own = one(Number(query.get("ComparisonNum")));
        const close = (from) => closeOn(howOf(from.DocNum), 0.34);
        const Closer = own && { AspectRatio: 4 / 3, Before: close(own.Before), After: close(own.After) };
        return { Comparison: own ? { ...own, ...(own.SetNum && { Closer }) } : null };
      }
      const [before, after] = two.toSorted((a, b) => a - b);
      if (!howOf(before) || !howOf(after)) return { Comparison: null };
      const made = comparison(null, PatNum, [before, after], {
        LinedUpBy: query.has("ComparePoints") ? "Points" : "Server",
      });
      return { Comparison: made };
    },
    /** saveImageShares. `refuse(status, code, title)` makes the error. */
    save({ PatNum, Items }, needs, refuse) {
      const touched = { Shares: [], Comparisons: [] };
      for (const item of Items) {
        if (["Share", "Redraw", "ChangeCaption"].includes(item.Do)) needs("ImageShare");
        const number = item.Comparison?.ComparisonNum ?? item.ComparisonNum;
        const version = item.Comparison?.Version ?? item.Version;
        if (number && !one(number)) throw refuse(404, "not_found", "There is no such before and after");
        if (number && version && one(number).Version !== version) throw refuse(412, "precondition_failed", "Changed");
      }
      for (const item of Items) {
        if (item.Do === "PutAway" || item.Do === "DeleteComparison") {
          comparisons = comparisons.filter((each) => each.ComparisonNum !== item.ComparisonNum);
          continue;
        }
        if (item.Do === "Stop") {
          shares = shares.map((each) =>
            each.ShareNum === item.ShareNum ? { ...each, DateTimeEnded: "2027-01-13T01:45:00Z" } : each,
          );
          touched.Shares.push(shares.find((each) => each.ShareNum === item.ShareNum));
          continue;
        }
        if (item.Do === "ChangeCaption" || item.Do === "Redraw") {
          shares = shares.map((each) =>
            each.ShareNum === item.ShareNum
              ? { ...each, ...("Caption" in item && { Caption: item.Caption }), HasChanged: false }
              : each,
          );
          touched.Shares.push(shares.find((each) => each.ShareNum === item.ShareNum));
          continue;
        }
        const made = item.Comparison ? keep(PatNum, item.Comparison) : one(item.ComparisonNum);
        if (made) touched.Comparisons.push(made);
        if (item.Do !== "Share") continue;
        const of = made
          ? { ComparisonNum: made.ComparisonNum }
          : item.MountNum
            ? { MountNum: item.MountNum }
            : { DocNum: item.DocNum };
        const there = shares.find(
          (each) =>
            !each.DateTimeEnded && ["ComparisonNum", "DocNum", "MountNum"].every((name) => each[name] === of[name]),
        );
        const share = there ?? {
          ShareNum: next("share"),
          PatNum,
          ...of,
          Caption: item.Caption ?? null,
          // Half past five in the practice: in UTC it is the next day already.
          DateTimeShared: "2027-01-13T01:30:00Z",
          UserNumShared: 1,
          DateTimeEnded: null,
          Looks: 0,
        };
        if (!there) shares = [share, ...shares];
        touched.Shares.push(share);
      }
      return touched;
    },
  };
}
