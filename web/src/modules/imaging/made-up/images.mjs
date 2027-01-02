// SPDX-License-Identifier: AGPL-3.0-or-later
// For the made-up web server: invented images of invented patients, in the shapes of the API and of docs/web-server.md, "Pictures". Every picture
// has the number of its document in it, so that one sees at once when it stands at the wrong place.
import { createCipheriv } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { staff } from "../../../../dev/people.mjs";
import { File, needs, pass, refuse } from "../../../../dev/world.mjs";
import { film } from "./film.mjs";

const day = (number) =>
  `2026-${String(1 + (number % 12)).padStart(2, "0")}-${String(1 + (number % 28)).padStart(2, "0")}`;
/** Whoever has this many X-rays in one category: to try long lists. */
const many = { patient: 920, count: 500 };

const categories = [
  [101, "Forms", "", false],
  [102, "X-rays", "X", false],
  [103, "Photos", "M", false],
  [104, "Old scans", "", true],
  [105, "Letters", "", false],
  [106, "Insurance cards", "", false],
].map(([DefNum, ItemName, ItemValue, IsHidden], ItemOrder) => ({
  DefNum,
  Category: "ImageCats",
  ItemOrder,
  ItemName,
  ItemValue,
  ItemColor: 0,
  IsHidden,
}));

/** Dr. Example, who took them. Hidden, so that no other page offers this one beside those of the appointment book. */
const dentist = { ProvNum: 21, IsHidden: true, ...staff.find((one) => one.Abbr === "EXAM") };

const slotDef = (MountDefNum, ItemOrder, Xpos, ToothNumbers) => ({
  MountItemDefNum: MountDefNum * 100 + ItemOrder,
  MountDefNum,
  ItemOrder,
  Xpos,
  Ypos: 10,
  Width: 300,
  Height: 230,
  RotateOnAcquire: 0,
  ToothNumbers,
  TextShowing: "",
  FontSize: 0,
});

export const lists = {
  Providers: [dentist],
  Defs: categories,
  Prefs: [
    { PrefNum: 1, PrefName: "ImagingOrderDescending", ValueString: "1" },
    { PrefNum: 2, PrefName: "UseInternationalToothNumbers", ValueString: "0" },
  ],
  // The layouts of the practice, with their slots and texts at "/mountdefs/{}/Whole".
  MountDefs: [
    {
      MountDefNum: 1,
      Description: "Bitewings, 4",
      ItemOrder: 0,
      Width: 1260,
      Height: 250,
      ColorBack: -16777216,
      DefaultCat: 102,
    },
    { MountDefNum: 2, Description: "Photos, 2", ItemOrder: 1, Width: 640, Height: 300, ColorBack: -1, DefaultCat: 103 },
  ],
  // 1 is for X-rays, 2 for the camera.
  MountItemDefs: [
    slotDef(1, 1, 10, "1-4"),
    slotDef(1, 2, 320, "28-32"),
    slotDef(1, 3, 630, "13-16"),
    slotDef(1, 4, 940, "17-20"),
    slotDef(2, 1, 10, ""),
    slotDef(2, 2, 330, ""),
  ],
  MountItemDefGuides: ["Smile", "Upper occlusal"].map((GuideLabel, at) => ({
    MountItemDefGuideNum: 201 + at,
    MountItemDefNum: 201 + at,
    GuideLabel,
    IsMirror: at === 1,
    SlotKind: at === 1 ? "Intraoral" : "Extraoral",
  })),
  UserOdPrefs: [{ UserOdPrefNum: 1, UserNum: 1, Fkey: 102, FkeyType: "ImageCategoryExpanded", ValueString: "" }],
};

// ---- Documents and mounts ----

const drawing = (more) => ({
  ImageDrawNum: 1,
  ColorDraw: -65536,
  DrawType: "Line",
  DrawingSegment: "10,10;90,90",
  ...more,
});
/** What is signed is the key of a signature: the document and its note, made into 16 letters. */
const signedText = "made-up document";
const scribble = Array.from({ length: 60 }, (_, at) => [
  20 + at * 5,
  Math.round(40 + 26 * Math.sin(at / 2.1) * Math.cos(at / 9)),
]);
const signatureFrom = (...points) => {
  const lock = createCipheriv("aes-128-cbc", signedText, Buffer.alloc(16));
  return Buffer.concat([lock.update(points.map((one) => one.join(",")).join(";")), lock.final()]).toString("base64");
};
const signature = signatureFrom(...scribble, [0, 0], [30, 66], [320, 62]);
/** All grays show, and that is stored: whoever brought it in has worked out its first brightness and contrast. */
const xray = {
  DocCategory: 102,
  ImgType: "Radiograph",
  ending: "dcm",
  width: 900,
  height: 700,
  WindowingMin: 0,
  WindowingMax: 255,
};
const singles = [
  {
    ...xray,
    Description: "Bitewing right",
    ToothNumbers: "2,3,30,31",
    Note: "Watch the contact between 3 and 4.\nCompare with the next recall.",
    WindowingMin: 20,
    WindowingMax: 220,
    drawings: [
      drawing({ DrawType: "ScaleValue", DrawingSegment: "20.5 1 mm" }),
      drawing({ ImageDrawNum: 2 }),
      drawing({
        ImageDrawNum: 3,
        ColorDraw: 0x80c4c4c4 | 0,
        DrawType: "Polygon",
        DrawingSegment: "300,100;600,100;600,300;300,300",
        Finding: { Service: "Pearl", Layer: 1, Details: "Made-up crown" },
      }),
    ],
  },
  {
    ...xray,
    Description: "Periapical, cropped and turned",
    ToothNumbers: "14",
    DegreesRotated: 90,
    IsFlipped: true,
    CropW: 300,
    CropH: 400,
    Adjustments: { Gamma: 1.1, Sharpen: 30, Smooth: "Off", IsAutoContrast: true, IsInverted: false },
  },
  { DocCategory: 103, ImgType: "Photo", ending: "jpg", width: 1200, height: 800, Description: "Smile, front" },
  {
    DocCategory: 103,
    ImgType: "Photo",
    ending: "jpg",
    width: 1200,
    height: 800,
    Description: "Lower jaw, turned",
    DegreesRotated: 90,
    HasSmallPicture: false,
  },
  {
    DocCategory: 101,
    ImgType: "Document",
    ending: "pdf",
    Description: "Consent",
    Signature: signature,
    Note: "Signed at the front desk.",
  },
  {
    DocCategory: 105,
    ImgType: "Document",
    ending: "png",
    width: 850,
    height: 1100,
    Description: "Referral letter",
    Signature: "changed",
  },
  { DocCategory: 105, ImgType: "File", ending: "docx", Description: "Draft of a letter" },
  {
    DocCategory: 103,
    ImgType: "File",
    ending: "mp4",
    Description: "Film of the bite",
    Adjustments: { Gamma: 1, Sharpen: 0, Smooth: "Off", IsAutoContrast: false, IsInverted: false, TrimEndMs: 3000 },
  },
  {
    DocCategory: 104,
    ImgType: "Document",
    ending: "png",
    width: 850,
    height: 1100,
    Description: "Paper chart, page 1",
  },
  {
    DocCategory: 999,
    ImgType: "Document",
    ending: "png",
    width: 850,
    height: 1100,
    Description: "From a category that is gone",
  },
  {
    DocCategory: 104,
    ImgType: "Document",
    ending: "jpg",
    HasSmallPicture: false,
    Description: "Scan that was cut off",
  },
  {
    DocCategory: 104,
    ImgType: "Document",
    ending: "png",
    width: 850,
    height: 1100,
    Description: "From a laboratory, still in its note",
    isInNote: true,
    HasSmallPicture: false,
  },
  {
    DocCategory: 101,
    ImgType: "Document",
    ending: "png",
    width: 850,
    height: 1100,
    Description: "Scan_0042.png",
    isInFolder: true,
    HasSmallPicture: false,
  },
  {
    ...xray,
    width: 1800,
    height: 1400,
    WindowingMax: 0,
    Description: "Scan_0043.dcm",
    isInFolder: true,
    HasSmallPicture: false,
  },
];
/** In the folder of this patient lie two files that nobody has recorded yet. */
const withFile = 913;
const slots = Array.from({ length: 18 }, (_, index) => ({
  MountItemNum: index + 1,
  ItemOrder: index + 1,
  Xpos: 20 + (index % 6) * 320,
  Ypos: 20 + Math.floor(index / 6) * 250,
  Width: 300,
  Height: 230,
  ToothNumbers: String(index + 1),
}));
const mountOffset = 700;

const layoutSlot = (ItemOrder, Xpos, ToothNumbers) => ({
  ItemOrder,
  Xpos,
  Ypos: 10,
  Width: 300,
  Height: 230,
  ToothNumbers,
});
const layouts = new Map([
  [
    1,
    [layoutSlot(1, 10, "1-4"), layoutSlot(2, 320, "28-32"), layoutSlot(3, 630, "13-16"), layoutSlot(4, 940, "17-20")],
  ],
  [2, [layoutSlot(1, 10, ""), layoutSlot(2, 330, "")]],
]);

/** Mounts that were made since, from this number on. Their slots are numbered by them: 500001 is the first of mount 5000. */
const firstMade = 5000;
const made = new Map();
let countMade = 0;
/** One that was deleted doesn't give its number back. */
const nextMade = () => firstMade + countMade++;

const slotsOf = (MountNum) =>
  (laidOut.get(MountNum)?.filter(({ ItemOrder }) => ItemOrder > 0) ?? made.get(MountNum)?.slots ?? slots).map(
    (slot) => ({
      ...slot,
      ToothNumbers: keptMounts.get(MountNum)?.teeth[slot.MountItemNum] ?? slot.ToothNumbers,
    }),
  );
/** What somebody has made of a mount's layout since: its slots and its texts. */
const laidOut = new Map();
const firstText = {
  MountItemNum: 40,
  ItemOrder: 0,
  Xpos: 20,
  Ypos: 770,
  Width: 900,
  Height: 50,
  TextShowing: "Made-up series",
  FontSize: 24,
};
const textsOf = (MountNum) =>
  laidOut.get(MountNum)?.filter(({ ItemOrder }) => ItemOrder === 0) ?? (made.has(MountNum) ? [] : [firstText]);

/** What is drawn, by image or mount. */
const drawingsOf = new Map();
let drawingsMade = 1;
/** What was saved of a document since this began: its fields, its filters, and how often. */
const kept = new Map();
const versionOf = (DocNum) => `"${DocNum}-${kept.get(DocNum)?.count ?? 0}"`;
const keep = (DocNum, { Document, Adjustments }) => {
  const before = kept.get(DocNum);
  kept.set(DocNum, {
    Document: { ...before?.Document, ...Document },
    Adjustments: Adjustments ?? before?.Adjustments,
    count: (before?.count ?? 0) + 1,
  });
};
/** Those that were deleted since. */
const gone = new Set();
/** The same of the mounts: what was saved, and how often. `teeth`: of its slots, by their number. */
const keptMounts = new Map();
const goneMounts = new Set();
const keepMount = (MountNum, fields, teeth) => {
  const before = keptMounts.get(MountNum);
  keptMounts.set(MountNum, {
    fields: { ...before?.fields, ...fields },
    teeth: { ...before?.teeth, ...teeth },
    count: (before?.count ?? 0) + 1,
  });
};
const mountVersion = (MountNum) => `"m${MountNum}-${keptMounts.get(MountNum)?.count ?? 0}"`;
/** The practice's own presets of Enhance. */
const presets = new Map();
/** Patients whose folder was looked through, and documents whose note a file was made of. */
const adopted = new Set();
const converted = new Set();
/** What was filed as it was taken, by its key. */
const captured = new Map();
/** Documents whose findings were deleted: as if they had never been sent. */
const unsent = new Set();
/** The blank forms of the practice. */
const forms = ["Consent for an extraction.pdf", "Medical history.pdf", "Receipt of privacy practices.pdf"];
/** Documents that were brought in since, by their number: from the 900th of their patient on. And files that were given and not yet recorded. */
const brought = new Map();
const files = new Map();
/** Small pictures that a page has given: of which version, and the bytes. By "d912004" and "m912". */
const smalls = new Map();
const smallOf = (key, version) => (smalls.get(key)?.version === version ? smalls.get(key).bytes : undefined);
/** As it was at the beginning, for the next test. */
export function forgetSaves() {
  brought.clear();
  files.clear();
  adopted.clear();
  converted.clear();
  captured.clear();
  unsent.clear();
  smalls.clear();
  kept.clear();
  gone.clear();
  keptMounts.clear();
  laidOut.clear();
  goneMounts.clear();
  made.clear();
  drawingsOf.clear();
  presets.clear();
  presets.set(1, {
    ImageAdjustPresetNum: 1,
    Description: "Our bitewings",
    ItemOrder: 0,
    WindowingMin: 10,
    WindowingMax: 225,
    Gamma: 0.95,
    Sharpen: 25,
    Smooth: "Off",
    IsAutoContrast: false,
    IsInverted: false,
    IsHidden: false,
  });
}
forgetSaves();

/** An image in none of the slots has an item of its own, from this number on. */
const beside = 50;
const isBeside = (MountItemNum) => MountItemNum % 100 >= beside;
const besideOf = (MountNum) => (made.has(MountNum) ? MountNum * 100 : 0) + beside;
// ---- What is drawn. One of an image has the image's number in its own, so that no two are the same.

const onMount = (ImageDrawNum, more) => drawing({ ImageDrawNum, DocNum: null, MountNum: 912, ...more });
/** Nobody has drawn on a mount but on the one of the first patient. */
const atFirst = {
  m912: [
    onMount(912_901, { DrawType: "ScaleValue", DrawingSegment: "10 1 mm" }),
    onMount(912_902, { ColorDraw: -256, DrawingSegment: "60,60;180,90;240,160" }),
    onMount(912_903, {
      DrawType: "Text",
      DrawText: "400,40;Watch this",
      ColorBack: -1,
      FontSize: 14,
      DrawingSegment: "",
    }),
    // Found on the image in slot 7, in the mount's pixels.
    onMount(912_904, {
      DocNum: 912_707,
      ColorDraw: 0x80c4005b | 0,
      DrawType: "Polygon",
      DrawingSegment: "60,300;200,300;200,400;60,400",
      Finding: { Service: "Pearl", Layer: 5, Details: "Made-up caries" },
    }),
  ],
};
/** `key`: "d912001" or "m912". */
function drawnOn(key, first = atFirst[key] ?? []) {
  if (!drawingsOf.has(key)) drawingsOf.set(key, first);
  return drawingsOf.get(key);
}
const drawnOnDocument = ({ Document: { DocNum }, drawings }) =>
  drawnOn(
    `d${DocNum}`,
    drawings.map((one) => ({ ...one, DocNum, ImageDrawNum: DocNum * 100 + one.ImageDrawNum })),
  );
const drawingVersion = (one) => `"${crc32(Buffer.from(JSON.stringify(one)))}"`;

/** In which mount an image is. The first ones are in that of the patient for whom they were made. */
const mountNumOf = ({ DocNum, MountItemNum }) =>
  MountItemNum >= firstMade * 100 ? Math.floor(MountItemNum / 100) : Math.floor(DocNum / 1000);

/** At the visit of Ines Demo (../../../../dev/people.mjs) when pictures were taken. */
const taken = "2026-05-14T09:10:00-07:00";

/** A document by its number: 912 004 is the fourth of patient 912. From 700 on they are in the patient's mount. */
function documentOf(DocNum, patients) {
  const PatNum = Math.floor(DocNum / 1000);
  const at = DocNum % 1000;
  if (gone.has(DocNum)) return undefined;
  if (!patients.some((one) => one.PatNum === PatNum)) return undefined;
  const isMany = PatNum === many.patient;
  let made = isMany ? undefined : singles[at - 1];
  if (isMany && at >= 1 && at <= many.count) made = { ...xray, Description: `X-ray ${at}` };
  // Two slots stay empty, and one image is beside the mount.
  const slot = at - mountOffset;
  if (!isMany && slot >= 1 && slot <= 16)
    made = {
      ...xray,
      Description: `Full mouth ${slot}`,
      MountItemNum: slot,
      IsFlipped: slot === 2,
      DegreesRotated: slot === 3 ? 180 : 0,
      ...(slot === 4 && { CropX: 40, CropY: 20, CropW: 600, CropH: 460 }),
    };
  if (!isMany && slot === 17) made = { ...xray, Description: "Retake", MountItemNum: beside };
  made ??= brought.get(DocNum);
  if (!made) return undefined;
  const {
    ending,
    width,
    height,
    drawings = [],
    Adjustments = null,
    HasSmallPicture = true,
    isInFolder = false,
    isInNote = false,
    ...Document
  } = made;
  if (isInFolder && !(PatNum === withFile && adopted.has(PatNum))) return undefined;
  const IsNoteFile = isInNote && !converted.has(DocNum);
  return {
    IsNoteFile,
    width,
    height,
    drawings: drawings.map((one) => ({ ...one, DocNum })),
    Adjustments: kept.get(DocNum)?.Adjustments ?? Adjustments,
    HasSmallPicture:
      (HasSmallPicture && ["dcm", "jpg", "png"].includes(ending)) ||
      smallOf(`d${DocNum}`, versionOf(DocNum)) !== undefined,
    isColor: Document.ImgType === "Photo",
    Document: {
      DocNum,
      PatNum,
      DateCreated: `${day(at)}T10:${String(at % 60).padStart(2, "0")}:00-08:00`,
      FileName: IsNoteFile ? "" : `Invented${DocNum}.${ending}`,
      Note: "",
      Signature: "",
      SigIsTopaz: false,
      ...Document,
      ...kept.get(DocNum)?.Document,
    },
  };
}

/** Those that were made for a patient, whose ever they are now. */
const madeFor = (PatNum, patients) =>
  Array.from({ length: 999 }, (_, index) => documentOf(PatNum * 1000 + index + 1, patients)).filter(Boolean);
/** With those that came from another patient since. */
const all = (PatNum, patients) =>
  [
    ...madeFor(PatNum, patients),
    ...[...kept.keys()]
      .filter((DocNum) => Math.floor(DocNum / 1000) !== PatNum)
      .map((DocNum) => documentOf(DocNum, patients))
      .filter(Boolean),
  ].filter(({ Document }) => Document.PatNum === PatNum);
const mountDocuments = (MountNum, patients) =>
  (made.has(MountNum)
    ? [...new Set([...kept.keys(), ...brought.keys()])].map((DocNum) => documentOf(DocNum, patients)).filter(Boolean)
    : madeFor(MountNum, patients)
  ).filter(({ Document }) => Document.MountItemNum && mountNumOf(Document) === MountNum);
/** The second image of each patient was sent and had nothing. */
const analysisOf = (DocNum) =>
  DocNum % 1000 === 2 && !unsent.has(DocNum) ? { Status: "NoResults", DateTSent: taken, DateTChecked: taken } : null;
/** The first two X-rays of one patient are one taken once: as the staff sees it, and its original. */
const pair = { DocumentPairNum: 1, DocNumDisplay: 913001, DocNumOriginal: 913002 };
const pairOf = (DocNum) =>
  DocNum === pair.DocNumDisplay
    ? { DocNum: pair.DocNumOriginal, Is: "Original", IsGone: gone.has(pair.DocNumOriginal) }
    : DocNum === pair.DocNumOriginal
      ? { DocNum: pair.DocNumDisplay, Is: "Display", IsGone: gone.has(pair.DocNumDisplay) }
      : null;
const shown = ({ Document, Adjustments, IsNoteFile }) => ({
  Document,
  ETag: versionOf(Document.DocNum),
  IsNoteFile,
  Adjustments,
  Pair: pairOf(Document.DocNum),
  Analysis: analysisOf(Document.DocNum),
});
/** Each patient but one is made with a mount of their own number. */
const mountOf = (MountNum) => ({
  MountNum,
  PatNum: MountNum,
  DocCategory: 102,
  DateCreated: taken,
  ProvNum: dentist.ProvNum,
  Description: "Full mouth",
  Note: "",
  Width: 1940,
  Height: 820,
  ColorBack: -16777216,
  ColorFore: -1,
  ColorTextBack: 0,
  ...made.get(MountNum)?.mount,
  ...keptMounts.get(MountNum)?.fields,
});
const hasMount = (MountNum, patients) =>
  !goneMounts.has(MountNum) &&
  (made.has(MountNum) || (MountNum !== many.patient && patients.some((one) => one.PatNum === MountNum)));

function imagesModule(PatNum, patients) {
  const person = patients.find((one) => one.PatNum === PatNum);
  if (!person) return undefined;
  const Guarantor = person.Guarantor ?? PatNum;
  const family = patients.filter((one) => (one.Guarantor ?? one.PatNum) === Guarantor);
  const rows = all(PatNum, patients)
    .filter(({ Document }) => !Document.MountItemNum)
    .map(({ Document, HasSmallPicture }) => ({
      DocNum: Document.DocNum,
      DocCategory: Document.DocCategory,
      Description: Document.Description,
      DateCreated: Document.DateCreated,
      ImgType: Document.ImgType,
      FileName: Document.FileName,
      ...(Document.Signature && { IsSigned: true }),
      HasSmallPicture,
      ...(HasSmallPicture && { SmallPictureVersion: versionOf(Document.DocNum) }),
    }));
  for (const MountNum of [...patients.map((one) => one.PatNum), ...made.keys()]) {
    const mount = mountOf(MountNum);
    if (!hasMount(MountNum, patients) || mount.PatNum !== PatNum) continue;
    rows.push({
      MountNum,
      DocCategory: mount.DocCategory,
      Description: mount.Description,
      DateCreated: mount.DateCreated,
      // Of one that was just made there is none.
      HasSmallPicture: !made.has(MountNum) || smallOf(`m${MountNum}`, mountVersion(MountNum)) !== undefined,
      SmallPictureVersion: mountVersion(MountNum),
    });
  }
  return {
    PatNum,
    Family: {
      Guarantor,
      Members: family.map(({ PatNum, LName, FName, PatStatus }) => ({ PatNum, LName, FName, PatStatus })),
    },
    MemberFacts: family.map(({ PatNum, Age }) => ({ PatNum, AgeYears: Age, AgeMonths: null, IsMerged: false })),
    Images: rows,
    ETags: [],
    Covers: { PatNums: [PatNum] },
  };
}

// ---- Pictures ----

/** The strokes of each digit, as on a pocket calculator: top, upper left, upper right, middle, lower left, lower right, bottom. */
const strokes = [
  "1110111",
  "0010010",
  "1011101",
  "1011011",
  "0111010",
  "1101011",
  "1101111",
  "1010010",
  "1111111",
  "1111011",
];
/** 0 at `from`, 1 at `to`, and soft between them. */
const soft = (from, to, value) => {
  const part = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return part * part * (3 - 2 * part);
};
/** From 0 to 1, always the same for the same place. */
const chance = (a, b) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
/** How wide half a tooth is, in parts of its place in the row. `depth`: 0 where it bites, 1 at the end of the jaw. */
function halfOf(depth) {
  const round = depth < 0.1 ? Math.sqrt(Math.max(0, 1 - (1 - depth / 0.1) ** 2)) : 1;
  return (0.47 - 0.1 * soft(0.2, 0.42, depth) - 0.06 * soft(0.42, 0.56, depth)) * (0.55 + 0.45 * round);
}

/** An X-ray of two rows of teeth, drawn by rule: nobody's. 0 to 1 for each point, with the number of the picture in a corner, as on a film. */
function draw(width, height, number) {
  const points = new Float32Array(width * height);
  const text = String(number);
  const size = Math.max(3, width / 62);
  const isInk = (x, y) => {
    const column = Math.floor((x - width * 0.03) / (size * 1.6));
    const digit = strokes[Number(text[column])];
    if (x < width * 0.03 || !digit) return false;
    const u = (x - width * 0.03 - column * size * 1.6) / size;
    const v = (y - height * 0.03) / size;
    const near = (value, line) => Math.abs(value - line) < 0.12;
    const isIn = u > -0.1 && u < 1.1;
    return (
      (digit[0] === "1" && near(v, 0) && isIn) ||
      (digit[3] === "1" && near(v, 1) && isIn) ||
      (digit[6] === "1" && near(v, 2) && isIn) ||
      (digit[1] === "1" && near(u, 0) && v > 0 && v < 1) ||
      (digit[2] === "1" && near(u, 1) && v > 0 && v < 1) ||
      (digit[4] === "1" && near(u, 0) && v > 1 && v < 2) ||
      (digit[5] === "1" && near(u, 1) && v > 1 && v < 2)
    );
  };
  const count = Math.max(2, Math.round((3.1 * width) / height));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [u, v] = [x / width, y / height];
      // The rows bend a little, and the lower one stands half a tooth further.
      const bite = 0.5 + 0.03 * Math.sin(u * 3 + number);
      const isUpper = v < bite;
      const depth = (Math.abs(v - bite) - 0.012) / 0.5;
      const along = u * count + (isUpper ? 0.2 : 0.62) + chance(number, 1) * 0.5;
      const tooth = Math.floor(along);
      const across = along - tooth - 0.5;
      const from = Math.abs(across);
      const grain = chance(x, y) - 0.5;
      // Cheek and air, then the bone with its fine net.
      let value = 0.07 + 0.1 * soft(0, 0.5, depth) + 0.02 * grain;
      const crest = 0.5 + 0.03 * Math.cos(along * 2 * Math.PI);
      const net =
        Math.sin(x * (95 / width) + 3 * Math.sin(y * (60 / height))) *
        Math.sin(y * (80 / height) + 2 * Math.sin(x * (50 / width)));
      value += soft(crest, crest + 0.05, depth) * (0.2 + 0.05 * net + 0.04 * grain);
      // The tooth: a crown, and two roots that end in points.
      const crown =
        depth > 0 && depth < 0.56 ? halfOf(depth) - from - soft(0.44, 0.56, depth) * Math.max(0, 0.16 - from) : -1;
      const long = Math.max(0, (depth - 0.4) / 0.56);
      const root = depth >= 0.4 && long < 1 ? 0.15 * Math.sqrt(1 - long) - Math.abs(from - 0.19 - 0.03 * long) : -1;
      const inside = Math.max(crown, root);
      const body = soft(0, 0.035, inside);
      let gray = 0.52 + 0.1 * soft(0, 0.2, inside);
      // Enamel is the brightest, the nerve is dark.
      const rim = (1 - soft(0.05, 0.1, crown)) * (1 - soft(0.3, 0.38, depth)) + (1 - soft(0.06, 0.12, depth));
      gray += 0.24 * Math.min(1, Math.max(0, rim));
      const chamber = 1 - soft(0.7, 1.1, Math.hypot(across / 0.15, (depth - 0.33) / 0.075));
      const canal =
        depth > 0.36 && long < 0.85
          ? 1 - soft(0.012, 0.03, Math.abs(from - 0.17 * soft(0.33, 0.5, depth) - 0.02 * long))
          : 0;
      gray -= 0.2 * Math.max(chamber, 0.8 * canal);
      // Some have a filling.
      const isFilled = chance(tooth + (isUpper ? 0 : 40), number) > 0.62;
      const filling = isFilled ? 1 - soft(0.85, 1, Math.max(Math.abs(across + 0.05) / 0.2, (depth - 0.02) / 0.15)) : 0;
      value = value * (1 - body) + (gray * (1 - filling) + 0.97 * filling) * body;
      // The number isn't all of one gray, as that would be what most of the picture has.
      points[y * width + x] = isInk(x, y)
        ? 1 - ((x + y) % 64) / 3200
        : Math.min(0.98, Math.max(0, value + 0.02 * grain));
    }
  return points;
}

/** Every pixel of an X-ray, 12 bits deep, as docs/image-viewer.md describes the form. */
function pixelForm({ width, height, Document }) {
  const points = draw(width, height, Document.DocNum);
  const body = Buffer.alloc(32 + 2 * points.length);
  body.write("OPX1", "ascii");
  body.writeUInt32LE(width, 4);
  body.writeUInt32LE(height, 8);
  body.set([16, 12, 2, 0, 0], 12);
  for (let at = 0; at < points.length; at++) body.writeUInt16LE(Math.round(4095 * points[at]), 32 + 2 * at);
  return body;
}

function png(width, height, points, isColor) {
  const channels = isColor ? 3 : 1;
  const raw = Buffer.alloc(height * (1 + width * channels));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const value = points[y * width + x];
      const at = y * (1 + width * channels) + 1 + x * channels;
      raw[at] = Math.round(255 * value);
      if (isColor) raw.set([Math.round(150 * value), Math.round(140 * value)], at + 1);
    }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, isColor ? 2 : 0, 0, 0, 0], 8);
  const part = (name, data) => {
    const named = Buffer.concat([Buffer.from(name, "ascii"), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(named));
    return Buffer.concat([length, named, sum]);
  };
  const begin = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    begin,
    part("IHDR", head),
    part("IDAT", deflateSync(raw, { level: 1 })),
    part("IEND", Buffer.alloc(0)),
  ]);
}

/** Brightness, contrast, gamma and invert as the record says. Sharpen, smooth and auto contrast are left out: this is only made up. */
function look(points, { WindowingMin = 0, WindowingMax = 0 }, Adjustments) {
  const { Gamma = 1, IsInverted = false } = Adjustments ?? {};
  const [low, high] = WindowingMax === 0 ? [0, 1] : [WindowingMin / 255, WindowingMax / 255];
  return points.map((point) => {
    const value = Math.min(1, Math.max(0, (point - low) / (high - low))) ** (1 / Gamma);
    return IsInverted ? 1 - value : value;
  });
}

/** No larger than `size` at its longer side. */
function picture({ width, height, isColor, Document, Adjustments }, size) {
  const scale = Math.min(1, size / Math.max(width, height));
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
  return png(w, h, look(draw(w, h, Document.DocNum), Document, Adjustments), isColor);
}

function pdf(number) {
  const text = `BT /F1 24 Tf 72 700 Td (Invented document ${number}) Tj ET`;
  const parts = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let file = "%PDF-1.4\n";
  const places = parts.map((part, at) => {
    const place = file.length;
    file += `${at + 1} 0 obj\n${part}\nendobj\n`;
    return place;
  });
  const end = file.length;
  file += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n`;
  for (const place of places) file += `${String(place).padStart(10, "0")} 00000 n \n`;
  return Buffer.from(
    `${file}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${end}\n%%EOF\n`,
    "latin1",
  );
}

// ---- Answers ----

const addresses = [
  ["module", /^\/api\/v1\/imagesmodules\/(\d+)$/],
  ["choice", /^\/api\/v1\/patients\/(\d+)\/ImagesToChoose$/],
  ["document", /^\/api\/v1\/documents\/(\d+)\/View$/],
  ["signature", /^\/api\/v1\/documents\/(\d+)\/Signature$/],
  ["file", /^\/api\/v1\/documents\/(\d+)\/File$/],
  ["thumbnail", /^\/api\/v1\/documents\/(\d+)\/Thumbnail$/],
  ["mount", /^\/api\/v1\/mounts\/(\d+)\/View$/],
  ["mountThumbnail", /^\/api\/v1\/mounts\/(\d+)\/Thumbnail$/],
  ["full", /^\/app\/images\/(\d+)\/Full$/],
  ["small", /^\/app\/images\/(\d+)\/Small$/],
  ["whole", /^\/app\/images\/(\d+)\/Whole$/],
];

/** An answer with the practice's lists, and in them the rows that Imaging needs. */
export const withImageLists = (answer) => ({
  ...answer,
  Items: answer.Items.map((list) => ({ ...list, Rows: [...list.Rows, ...(lists[list.Name] ?? [])] })),
});

const noPicture = { refused: 415, code: "no_picture", title: "This file can't be shown as a picture." };

/**
 * The answer to a request for something of Imaging: an object, `{ bytes, type, headers }` for a file, or `{ refused, code, title }`.
 * Undefined when it isn't one of these, null when there is no such image.
 */
export function imagesAnswer(method, url, patients) {
  if (method !== "GET") return undefined;
  const found = addresses.map(([what, pattern]) => [what, pattern.exec(url.pathname)]).find(([, match]) => match);
  if (!found) return undefined;
  const [what, match] = found;
  const number = Number(match[1]);
  if (what === "module") return imagesModule(number, patients) ?? null;
  if (what === "choice") {
    const { PatNum, Images, Covers } = imagesModule(number, patients) ?? {};
    // Whether one is signed stays away here.
    return PatNum ? { PatNum, Images: Images.map(({ IsSigned: _, ...row }) => row), Covers } : null;
  }
  if (what === "mount" || what === "mountThumbnail") {
    if (!hasMount(number, patients)) return null;
    const own = smallOf(`m${number}`, mountVersion(number));
    if (what === "mountThumbnail" && own) return { bytes: own, type: "image/jpeg" };
    if (what === "mountThumbnail") return { bytes: png(150, 100, draw(150, 100, number), false), type: "image/png" };
    const inMount = mountDocuments(number, patients);
    return {
      Mount: mountOf(number),
      ETag: mountVersion(number),
      Items: [
        ...slotsOf(number),
        ...textsOf(number),
        ...inMount
          .map(({ Document }) => Document.MountItemNum)
          .filter(isBeside)
          .map((MountItemNum) => ({ MountItemNum, ItemOrder: -1, Xpos: 0, Ypos: 0, Width: 300, Height: 230 })),
      ],
      Guides: made.get(number)?.guides ?? [],
      Documents: inMount.map(shown),
      Drawings: drawnOn(`m${number}`),
      Covers: { PatNums: [mountOf(number).PatNum] },
    };
  }
  const one = documentOf(number, patients);
  if (!one) return null;
  const { Document } = one;
  const headers = {
    "Openpms-Image-Width": String(one.width),
    "Openpms-Image-Height": String(one.height),
    ETag: `"s${versionOf(number).slice(1)}`,
  };
  switch (what) {
    case "document":
      return {
        ...shown(one),
        Drawings: drawnOnDocument(one),
        Place: Document.MountItemNum
          ? {
              MountNum: mountNumOf(Document),
              Description: mountOf(mountNumOf(Document)).Description,
              MountItemNum: Document.MountItemNum,
              ItemOrder:
                slotsOf(mountNumOf(Document)).find((slot) => slot.MountItemNum === Document.MountItemNum)?.ItemOrder ??
                -1,
            }
          : null,
        FileSize: 123_456,
        Covers: { PatNums: [Document.PatNum] },
      };
    case "signature":
      return {
        IsSigned: Document.Signature !== "",
        Valid: Document.Signature === "" ? null : Document.Signature !== "changed",
        KeyText:
          Document.Signature && Document.Signature !== "changed" ? Buffer.from(signedText).toString("base64") : null,
        KeyTextWithoutFile: "",
      };
    case "file":
      if (Document.FileName.endsWith(".pdf")) return { bytes: pdf(number), type: "application/pdf" };
      if (Document.FileName.endsWith(".mp4")) return { bytes: film, type: "video/mp4" };
      if (one.width) return { bytes: picture(one, Number.POSITIVE_INFINITY), type: "image/png" };
      return { bytes: new TextEncoder().encode("Made up, and no real file."), type: "application/octet-stream" };
    case "thumbnail":
      if (smallOf(`d${number}`, versionOf(number)))
        return { bytes: smallOf(`d${number}`, versionOf(number)), type: "image/jpeg" };
      return one.HasSmallPicture ? { bytes: picture(one, 150), type: "image/png" } : null;
    case "small":
      if (!one.width) return noPicture;
      return { bytes: picture(one, Number(url.searchParams.get("Longest")) || 600), type: "image/png", headers };
    case "whole":
      if (!one.width) return noPicture;
      return { bytes: picture(one, Math.max(one.width, one.height)), type: "image/png", headers };
    default:
      if (!one.width) return noPicture;
      if (one.isColor) {
        const longest = Number(url.searchParams.get("Colors"));
        if (!longest) return { refused: 415, code: "not_gray", title: "This picture has colors." };
        return { bytes: picture(one, longest), type: "image/png", headers };
      }
      return { bytes: pixelForm(one), type: "application/octet-stream", headers: { ETag: `"f${number}"` } };
  }
}

// ---- Saves -----------------------------------------------------------------------------------------------------------------------------

/** What saves something, and the lists that only saving needs, for `routes` of dev/world.mjs. */
export function savesOf({ patients, change }) {
  const presetOf = (number) => {
    const preset = presets.get(number);
    if (!preset) throw refuse(404, "not_found", "There is no such preset");
    return preset;
  };
  const etagOf = (preset) => `"${Buffer.from(JSON.stringify(preset)).toString("base64url").slice(-40)}"`;
  /** The one that somebody may change, as they have seen it. */
  const seen = ({ nums: [number], session, request }) => {
    needs(session, "ImageAdjustPresets");
    const preset = presetOf(number);
    if (request.headers["if-match"] !== etagOf(preset))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
    return preset;
  };
  const old = () => refuse(412, "precondition_failed", "Changed by somebody else");
  const ownerOf = (DocNum) => kept.get(DocNum)?.Document.PatNum ?? Math.floor(DocNum / 1000);
  const tellDocument = (DocNum, what = "updated", PatNum = ownerOf(DocNum)) =>
    change({ Type: `document.${what}`, Resource: "documents", Key: DocNum, PatNum });
  const tellMount = (MountNum, what = "updated", { PatNum } = mountOf(MountNum)) =>
    change({ Type: `mount.${what}`, Resource: "mounts", Key: MountNum, PatNum });
  const drawingOf = (number, ETag) => {
    for (const [key, all] of drawingsOf) {
      const one = all.find(({ ImageDrawNum }) => ImageDrawNum === number);
      if (one && ETag !== undefined && ETag !== drawingVersion(one)) throw old();
      if (one) return { key, one };
    }
    throw refuse(404, "not_found", "There is no such drawing");
  };
  const tellDrawn = ({ DocNum, MountNum }) => (MountNum ? tellMount(MountNum) : tellDocument(DocNum));
  const mountSeen = (MountNum, ETag) => {
    if (!hasMount(MountNum, patients)) throw refuse(404, "not_found", "There is no such mount");
    if (ETag !== mountVersion(MountNum)) throw old();
    return mountOf(MountNum);
  };
  /** Any image, as somebody has seen it. */
  const anyOf = ({ DocNum, ETag }) => {
    const one = documentOf(DocNum, patients)?.Document;
    if (!one || ETag !== versionOf(DocNum)) throw old();
    return one;
  };
  /** An image of a mount, as somebody has seen it in this slot, or in any. */
  const imageOf = (MountNum, { DocNum, ETag }, slot) => {
    const one = mountDocuments(MountNum, patients).find(({ Document }) => Document.DocNum === DocNum)?.Document;
    if (!one || ETag !== versionOf(DocNum) || (slot && one.MountItemNum !== slot)) throw old();
    return one;
  };
  const put = (DocNum, MountItemNum, more) => {
    const ToothNumbers =
      slotsOf(mountNumOf({ DocNum, MountItemNum })).find((slot) => slot.MountItemNum === MountItemNum)?.ToothNumbers ??
      "";
    keep(DocNum, { Document: { MountItemNum, ToothNumbers, CropX: 0, CropY: 0, CropW: 0, CropH: 0, ...more } });
    tellDocument(DocNum);
  };
  /** What an image gets that comes into a mount. Its own teeth and its crop stay. */
  const ofMount = (MountNum, { ToothNumbers, CropX = 0, CropY = 0, CropW = 0, CropH = 0 }) => ({
    CropX,
    CropY,
    CropW,
    CropH,
    DocCategory: mountOf(MountNum).DocCategory,
    ...(ToothNumbers && { ToothNumbers }),
  });
  const tellPreset = (Key, what) =>
    change({ Type: `imageadjustpreset.${what}`, Resource: "imageadjustpresets", Key, PatNum: null });
  return {
    "POST /documents/Adopt": ({ given: { PatNum } }) => {
      const before = madeFor(PatNum, patients).map(({ Document }) => Document.DocNum);
      adopted.add(PatNum);
      const Items = madeFor(PatNum, patients)
        .map(({ Document }) => Document)
        .filter(({ DocNum }) => !before.includes(DocNum));
      for (const { DocNum } of Items) tellDocument(DocNum, "created");
      return { Items, CountRecategorized: 0 };
    },
    "GET /practicefiles": ({ query }) => ({
      Items:
        query.get("Folder") === "Forms"
          ? forms.map((Name) => ({ Name, Size: 41_000, ModifiedAt: "2026-02-03T09:00:00-08:00" }))
          : [],
    }),
    "GET /practicefiles/File": ({ query }) => {
      // Templates of letters, and what else other modules have.
      if (query.get("Folder") !== "Forms") return pass;
      if (!forms.includes(query.get("Name"))) throw refuse(404, "file_missing", "The file isn't there");
      return new File("application/pdf", pdf(query.get("Name")));
    },
    // What the page sends beside the file, in place of a form with both.
    "POST /documents/Files": ({ given: { PatNum, Extension, FileKey, Sha256, Origin } }) => {
      const before = files.get(FileKey);
      if (before) return before;
      const stored = { PatNum, FileName: `Invented${FileKey.slice(0, 8)}${Extension}`, FileKey, Size: 41_000, Sha256 };
      files.set(FileKey, { ...stored, Origin });
      return stored;
    },
    "POST /documents/Files/Discard": ({ given: { FileKey } }) => void files.delete(FileKey),
    "GET /documents/Store": () => ({ Kind: "Folder", AcceptsFiles: true, IsAvailable: true, MaxFileBytes: 20_000_000 }),
    "POST /documents": ({ session, answer, given: { Sha256: _, Origin, PatNum, FileName, ...fields } }) => {
      if (Origin !== "ImagesForm") needs(session, "ImageCreate");
      if (fields.MountItemNum) {
        const MountNum = mountNumOf({ DocNum: PatNum * 1000, MountItemNum: fields.MountItemNum });
        if (mountDocuments(MountNum, patients).some((one) => one.Document.MountItemNum === fields.MountItemNum))
          throw refuse(409, "slot_taken", "There is an image in this slot already");
        fields.DocCategory = mountOf(MountNum).DocCategory;
      }
      const DocNum = PatNum * 1000 + 900 + brought.size;
      const own = { ending: FileName.split(".").pop().toLowerCase(), width: 800, height: 600, Description: "" };
      // Whoever sees it first makes its small picture.
      own.HasSmallPicture = false;
      brought.set(DocNum, { ...own, DateCreated: taken, FileName, ...fields });
      tellDocument(DocNum, "created");
      answer.setHeader("ETag", versionOf(DocNum));
      return documentOf(DocNum, patients).Document;
    },
    "POST /documents/Copy": ({
      session,
      given: { DocNum, MountNum, PatNum, DocCategory, MountItemNum, WithDrawings },
    }) => {
      needs(session, "ImageCreate");
      const copy = (from, fields) => {
        const { Document } = documentOf(from, patients);
        const number = PatNum * 1000 + 900 + brought.size;
        const own = { ending: Document.FileName.split(".").pop().toLowerCase(), width: 800, height: 600 };
        brought.set(number, { ...own, ...Document, DocNum: number, MountItemNum: 0, Signature: "", ...fields });
        if (WithDrawings !== false) drawingsOf.set(`d${number}`, drawnOn(`d${from}`));
        tellDocument(number, "created", PatNum);
        return number;
      };
      if (DocNum) {
        if (MountItemNum) {
          const into = mountNumOf({ DocNum: PatNum * 1000, MountItemNum });
          if (mountDocuments(into, patients).some((one) => one.Document.MountItemNum === MountItemNum))
            throw refuse(409, "slot_taken", "There is an image in this slot already");
        }
        return { MountNum: null, DocNums: [copy(DocNum, { DocCategory, ...(MountItemNum && { MountItemNum }) })] };
      }
      const number = nextMade();
      const { ETag: _, ...mount } = mountOf(MountNum);
      const slots = slotsOf(MountNum).map((slot) => ({ ...slot, MountItemNum: number * 100 + slot.ItemOrder }));
      made.set(number, { mount: { ...mount, MountNum: number, PatNum, DocCategory }, slots });
      tellMount(number, "created");
      return { MountNum: number, DocNums: [] };
    },
    // As above, with the file by its key. With `Extra` it goes beside the slots.
    "POST /documents/Captures": ({ session, answer, given }) => {
      needs(session, "ImageCreate");
      const before = captured.get(given.CaptureKey);
      if (before) return { ...before, IsRepeated: true };
      const { CaptureKey, Images, Extra, MountNum, LogText: _, ...fields } = given;
      const [{ FileKey, DocCategory }] = Images;
      const { FileName } = files.get(FileKey) ?? {};
      if (!FileName) throw refuse(409, "file_missing", "The file isn't in the store");
      const MountItemNum = Extra ? besideOf(MountNum) : fields.MountItemNum;
      if (
        MountItemNum &&
        !Extra &&
        mountDocuments(MountNum, patients).some((one) => one.Document.MountItemNum === MountItemNum)
      )
        throw refuse(409, "slot_taken", "There is an image in this slot already");
      const DocNum = fields.PatNum * 1000 + 900 + brought.size;
      const own = { ending: FileName.split(".").pop().toLowerCase(), width: 800, height: 600, Description: "" };
      brought.set(DocNum, { ...own, FileName, DocCategory, ...fields, ...(MountItemNum && { MountItemNum }) });
      tellDocument(DocNum, "created");
      answer?.setHeader("ETag", versionOf(DocNum));
      const body = { CaptureKey, Document: documentOf(DocNum, patients).Document, IsRepeated: false };
      captured.set(CaptureKey, body);
      return body;
    },
    // The made-up tasks are in their own module. One of them has the first X-ray attached.
    "GET /taskattachments": ({ query }) => ({
      Items: [912001].includes(Number(query.get("DocNum"))) ? [{ TaskAttachmentNum: 1, TaskNum: 502 }] : [],
      Next: null,
    }),
    "GET /documentpairs": () => ({
      Items: [{ ...pair, CaptureId: "", Rendering: "vendor8-hd", Adjustments: "sharpen=2;rotate=90" }],
      Next: null,
    }),
    "POST /documents/{}/ConvertNote": ({ nums: [DocNum] }) => {
      if (!documentOf(DocNum, patients)?.IsNoteFile)
        throw refuse(409, "no_note_file", "The note of this document holds no file");
      converted.add(DocNum);
      keep(DocNum, { Document: {} });
      tellDocument(DocNum);
      return documentOf(DocNum, patients).Document;
    },
    "POST /documents/{}/Prepare": ({ nums: [DocNum], answer, given: { Window } }) => {
      const { Document } = documentOf(DocNum, patients) ?? {};
      if (!Document) throw refuse(404, "not_found", "There is no such document");
      // Once, and only for DICOM.
      if (Window && !Document.WindowingMax && Document.FileName.endsWith(".dcm")) {
        keep(DocNum, { Document: Window });
        tellDocument(DocNum);
      }
      answer.setHeader("ETag", versionOf(DocNum));
      return documentOf(DocNum, patients).Document;
    },
    "GET /imagedraws/{}": ({ nums: [number], answer }) => {
      const { one } = drawingOf(number);
      answer.setHeader("ETag", drawingVersion(one));
      return one;
    },
    "POST /imagedraws": ({ session, given, answer }) => {
      needs(session, "ImageEdit");
      const key = given.MountNum ? `m${given.MountNum}` : `d${given.DocNum}`;
      // The numbers that the first ones have must be known before.
      if (given.DocNum) drawnOnDocument(documentOf(given.DocNum, patients));
      const one = { DocNum: null, MountNum: null, ...given, ImageDrawNum: 500_000_000 + drawingsMade++ };
      const isOther = ({ DrawType }) => DrawType !== "ScaleValue" || one.DrawType !== "ScaleValue";
      drawingsOf.set(key, [...drawnOn(key).filter(isOther), one]);
      tellDrawn(one);
      answer.setHeader("ETag", drawingVersion(one));
      return one;
    },
    "PUT /imagedraws/{}": ({ session, nums: [number], given, request, answer }) => {
      needs(session, "ImageEdit");
      const { key, one } = drawingOf(number, request.headers["if-match"]);
      const now = { ...one, ...given };
      drawingsOf.set(
        key,
        drawingsOf.get(key).map((other) => (other === one ? now : other)),
      );
      tellDrawn(now);
      answer.setHeader("ETag", drawingVersion(now));
      return now;
    },
    "DELETE /imagedraws/{}": ({ session, nums: [number], request }) => {
      needs(session, "ImageEdit");
      const { key, one } = drawingOf(number, request.headers["if-match"]);
      if (one.Finding) throw refuse(409, "analysis_finding", "This was found by the analysis");
      drawingsOf.set(
        key,
        drawingsOf.get(key).filter((other) => other !== one),
      );
      tellDrawn(one);
    },
    "DELETE /documents/{}/Analysis": ({ session, nums: [DocNum], request }) => {
      needs(session, "ImageEdit");
      const one = documentOf(DocNum, patients)?.Document;
      // The version asked for is that of the analysis, which no answer of a document has.
      if (!one || request.headers["if-match"] !== "*") throw old();
      unsent.add(DocNum);
      drawnOnDocument(documentOf(DocNum, patients));
      for (const key of [`d${DocNum}`, ...(one.MountItemNum ? [`m${mountNumOf(one)}`] : [])])
        drawingsOf.set(
          key,
          drawnOn(key).filter((other) => !other.Finding || other.DocNum !== DocNum),
        );
      tellDocument(DocNum);
    },
    "PUT /documents/{}/Thumbnail": ({ nums: [DocNum], request, given: { Picture } }) => {
      anyOf({ DocNum, ETag: request.headers["if-match"] });
      smalls.set(`d${DocNum}`, { version: versionOf(DocNum), bytes: Buffer.from(Picture, "base64") });
    },
    "PUT /mounts/{}/Thumbnail": ({ nums: [MountNum], request, given: { Picture } }) => {
      mountSeen(MountNum, request.headers["if-match"]);
      smalls.set(`m${MountNum}`, { version: mountVersion(MountNum), bytes: Buffer.from(Picture, "base64") });
    },
    "POST /documents/Adjustments": ({ session, given: { Items } }) => {
      needs(session, "ImageEdit");
      return {
        Items: Items.map(({ DocNum, WindowingMin, WindowingMax, Filters }) => {
          const one = documentOf(DocNum, patients);
          if (!one) return { DocNum, Saved: false, Refused: "not_found" };
          if (one.Document.Signature) return { DocNum, Saved: false, Refused: "signed" };
          keep(DocNum, {
            Document: WindowingMax === undefined ? {} : { WindowingMin, WindowingMax },
            Adjustments: Filters,
          });
          change({ Type: "document.updated", Resource: "documents", Key: DocNum, PatNum: one.Document.PatNum });
          return { DocNum, Saved: true, Refused: null };
        }),
      };
    },
    "PUT /documents/{}": ({ nums: [DocNum], session, request, answer, given: { Reason, SlotTeethToo, ...fields } }) => {
      const before = documentOf(DocNum, patients)?.Document;
      if (!before) throw refuse(404, "not_found", "There is no such image");
      if (!brought.has(DocNum)) needs(session, "ImageEdit");
      if (request.headers["if-match"] !== versionOf(DocNum))
        throw refuse(412, "precondition_failed", "Changed by somebody else");
      const isTurned = (fields.DegreesRotated ?? before.DegreesRotated) !== before.DegreesRotated && Reason !== "Flip";
      if (isTurned && before.CropW > 0 && before.CropX && before.CropY)
        throw refuse(422, "crop_first", "Remove crop before attempting to change rotation.");
      keep(DocNum, { Document: fields });
      tellDocument(DocNum);
      if (SlotTeethToo && before.MountItemNum) {
        keepMount(mountNumOf(before), {}, { [before.MountItemNum]: fields.ToothNumbers });
        tellMount(mountNumOf(before));
      }
      answer.setHeader("ETag", versionOf(DocNum));
      return documentOf(DocNum, patients).Document;
    },
    "POST /documents/{}/Sign": ({ nums: [DocNum], session, request, answer, given: { Note, Strokes, Clear } }) => {
      const before = documentOf(DocNum, patients)?.Document;
      if (!before) throw refuse(404, "not_found", "There is no such image");
      needs(session, before.Signature ? "SignedImageEdit" : "ImageSignatureCreate");
      if (request.headers["if-match"] !== versionOf(DocNum)) throw old();
      const isOther = Note !== undefined && Note !== before.Note;
      const Signature = Strokes
        ? signatureFrom(...Strokes.flatMap((one) => [...one, [0, 0]]))
        : Clear || isOther
          ? ""
          : before.Signature;
      keep(DocNum, { Document: { Note: Note ?? before.Note, Signature } });
      tellDocument(DocNum);
      answer.setHeader("ETag", versionOf(DocNum));
      return documentOf(DocNum, patients).Document;
    },
    "DELETE /documents/{}": ({ nums: [DocNum], url, session, request }) => {
      if (!documentOf(DocNum, patients)) throw refuse(404, "not_found", "There is no such image");
      if (url.searchParams.get("Reason") !== "Cancelled") needs(session, "ImageDelete");
      if (request.headers["if-match"] !== versionOf(DocNum)) throw old();
      gone.add(DocNum);
      tellDocument(DocNum, "deleted");
    },
    "PUT /mounts/{}": ({ nums: [MountNum], session, request, answer, given: { Reason: _, ...fields } }) => {
      needs(session, "ImageEdit");
      mountSeen(MountNum, request.headers["if-match"]);
      keepMount(MountNum, fields);
      if (fields.DocCategory)
        for (const { Document } of mountDocuments(MountNum, patients))
          keep(Document.DocNum, { Document: { DocCategory: fields.DocCategory } });
      tellMount(MountNum);
      answer.setHeader("ETag", mountVersion(MountNum));
      return mountOf(MountNum);
    },
    "GET /mounts/{}/Whole": ({ nums: [MountNum], answer }) => {
      if (!hasMount(MountNum, patients)) throw refuse(404, "not_found", "There is no such mount");
      answer.setHeader("ETag", mountVersion(MountNum));
      const beside = mountDocuments(MountNum, patients)
        .map(({ Document }) => Document.MountItemNum)
        .filter(isBeside)
        .map((MountItemNum) => ({ MountItemNum, ItemOrder: -1, Xpos: 0, Ypos: 0, Width: 300, Height: 230 }));
      return { ...mountOf(MountNum), Items: [...beside, ...textsOf(MountNum), ...slotsOf(MountNum)] };
    },
    "POST /mounts/Save": ({ session, request, answer, given: { MountNum, Items, ...fields } }) => {
      needs(session, "ImageEdit");
      mountSeen(MountNum, request.headers["if-match"]);
      const sent = new Set(Items.map(({ MountItemNum }) => MountItemNum));
      const taken = mountDocuments(MountNum, patients).map(({ Document }) => Document.MountItemNum);
      if (taken.some((slot) => !isBeside(slot) && !sent.has(slot)))
        throw refuse(409, "slot_has_image", "A slot that has an image can't be deleted");
      if (Items.some(({ TextShowing, FontSize }) => TextShowing && !FontSize))
        throw refuse(422, "invalid_slot", "A text needs a font size");
      const before = [...slotsOf(MountNum), ...textsOf(MountNum)];
      let free = Math.max(0, ...before.map(({ MountItemNum }) => MountItemNum));
      laidOut.set(
        MountNum,
        Items.map((one) => ({
          ...before.find(({ MountItemNum }) => MountItemNum === one.MountItemNum),
          ...one,
          MountItemNum: one.MountItemNum ?? ++free,
        })),
      );
      const teeth = laidOut.get(MountNum).map(({ MountItemNum, ToothNumbers }) => [MountItemNum, ToothNumbers]);
      keepMount(MountNum, fields, Object.fromEntries(teeth));
      tellMount(MountNum);
      answer.setHeader("ETag", mountVersion(MountNum));
      return { ...mountOf(MountNum), Items: laidOut.get(MountNum) };
    },
    "DELETE /mounts/{}": ({ nums: [MountNum], url, session, request }) => {
      const mount = mountSeen(MountNum, request.headers["if-match"]);
      const inMount = mountDocuments(MountNum, patients).map(({ Document }) => Document.DocNum);
      const named = url.searchParams.getAll("WithImages").flatMap((one) => one.split(",").map(Number));
      if (inMount.length > 0) {
        needs(session, "ImageDelete");
        if (named.length === 0) throw refuse(409, "mount_has_images", "The mount has images");
        if (inMount.some((one) => !named.includes(one)))
          throw refuse(409, "mount_changed", "This mount is open on another computer");
      }
      for (const DocNum of inMount) gone.add(DocNum);
      goneMounts.add(MountNum);
      for (const DocNum of inMount) tellDocument(DocNum, "deleted");
      tellMount(MountNum, "deleted", mount);
    },
    "POST /documents/MoveToPatient": ({ session, given: { PatNum, Documents, Mount } }) => {
      needs(session, "ImageDelete");
      if (!patients.some((one) => one.PatNum === PatNum)) throw refuse(404, "not_found", "There is no such patient");
      const images = (Mount?.Documents ?? Documents).map(anyOf);
      const before = Mount ? mountSeen(Mount.MountNum, Mount.ETag) : images[0];
      if (Mount && images.length !== mountDocuments(Mount.MountNum, patients).length) throw old();
      if (before.PatNum === PatNum) throw refuse(409, "same_patient", "This is the same patient; nothing was moved.");
      for (const { DocNum } of images) {
        keep(DocNum, { Document: { PatNum } });
        for (const one of [before.PatNum, PatNum]) tellDocument(DocNum, "updated", one);
      }
      if (Mount) {
        keepMount(Mount.MountNum, { PatNum });
        for (const one of [before, { PatNum }]) tellMount(Mount.MountNum, "updated", one);
      }
      return { DocNums: images.map(({ DocNum }) => DocNum), MountNum: Mount?.MountNum ?? null, FilesLeft: 0 };
    },
    "POST /mounts/{}/Drop": ({ nums: [MountNum], session, given: { Document, MountItemNum, InSlot } }) => {
      needs(session, "ImageEdit");
      const image = anyOf(Document);
      if (image.PatNum !== mountOf(MountNum).PatNum)
        throw refuse(409, "other_patient", "The image belongs to another patient");
      if (image.MountItemNum) throw refuse(409, "in_mount", "The image is in a mount already");
      const inMount = mountDocuments(MountNum, patients);
      const free = Math.max(besideOf(MountNum), ...inMount.map((one) => one.Document.MountItemNum)) + 1;
      const there = inMount.filter((one) => one.Document.MountItemNum === MountItemNum);
      if (MountItemNum && there.length > 0 !== Boolean(InSlot)) throw old();
      const other = InSlot && imageOf(MountNum, InSlot, MountItemNum);
      if (other) put(other.DocNum, free);
      put(image.DocNum, MountItemNum ?? free, ofMount(MountNum, image));
      return {
        MountNum,
        Documents: [image, other].filter(Boolean).map((one) => documentOf(one.DocNum, patients).Document),
      };
    },
    "POST /mounts/{}/Place": ({ nums: [MountNum], session, given: { Gesture, Document, MountItemNum, InSlot } }) => {
      needs(session, "ImageEdit");
      const image = imageOf(MountNum, Document);
      const inMount = mountDocuments(MountNum, patients);
      const free = Math.max(besideOf(MountNum), ...inMount.map((one) => one.Document.MountItemNum)) + 1;
      if (Gesture === "Unmount") put(image.DocNum, free);
      else {
        const there = inMount.filter((one) => one.Document.MountItemNum === MountItemNum);
        if (there.length > 0 !== Boolean(InSlot)) throw old();
        const other = InSlot && imageOf(MountNum, InSlot, MountItemNum);
        put(image.DocNum, MountItemNum);
        if (other) put(other.DocNum, Gesture === "MoveToSlot" ? image.MountItemNum : free);
      }
      return {
        MountNum,
        Documents: [image, InSlot].filter(Boolean).map((one) => documentOf(one.DocNum, patients).Document),
      };
    },
    "POST /mounts/{}/TakeOut": ({ nums: [MountNum], session, given: { Document } }) => {
      needs(session, "ImageEdit");
      const image = imageOf(MountNum, Document);
      const ToothNumbers = slotsOf(MountNum).find((slot) => slot.MountItemNum === image.MountItemNum)?.ToothNumbers;
      const { DocCategory, Description } = mountOf(MountNum);
      put(image.DocNum, 0, {
        DocCategory,
        Description: image.Description || Description,
        ToothNumbers: image.ToothNumbers || ToothNumbers || "",
      });
      return { MountNum, Documents: [documentOf(Document.DocNum, patients).Document] };
    },
    // The mount stays: in these answers it always is there.
    "POST /mounts/{}/Split": ({ nums: [MountNum], session, given: { Documents } }) => {
      needs(session, "ImageEdit");
      for (const { DocNum } of Documents.map((one) => imageOf(MountNum, one))) put(DocNum, 0);
      return { DocNums: Documents.map(({ DocNum }) => DocNum), MountDeleted: false, KeptFor: "Note" };
    },
    "POST /mounts/FromDef": ({ session, given: { PatNum, MountDefNum, DocCategory, MountKey } }) => {
      needs(session, "ImageCreate");
      const same = [...made].find(([, one]) => MountKey && one.key === MountKey);
      if (same) return mountOf(same[0]);
      const def = lists.MountDefs.find((one) => one.MountDefNum === MountDefNum);
      if (!def) throw refuse(404, "not_found", "There is no such layout");
      const MountNum = nextMade();
      const { Description, Width, Height, ColorBack, DefaultCat } = def;
      const fields = { Description, Width, Height, ColorBack, DocCategory: DocCategory ?? DefaultCat };
      const numberOf = ({ ItemOrder }) => MountNum * 100 + ItemOrder;
      made.set(MountNum, {
        key: MountKey,
        mount: { ...fields, MountNum, PatNum, ProvNum: null, DateCreated: new Date().toISOString() },
        slots: layouts.get(MountDefNum).map((slot) => ({ ...slot, MountItemNum: numberOf(slot) })),
        guides: lists.MountItemDefs.filter((one) => one.MountDefNum === MountDefNum).flatMap((slot) =>
          lists.MountItemDefGuides.filter((one) => one.MountItemDefNum === slot.MountItemDefNum).map(
            ({ GuideLabel, IsMirror, SlotKind }) => ({ MountItemNum: numberOf(slot), GuideLabel, IsMirror, SlotKind }),
          ),
        ),
      });
      tellMount(MountNum, "created");
      return mountOf(MountNum);
    },
    "POST /mounts/{}/Discard": ({ nums: [MountNum], session }) => {
      needs(session, "ImageCreate");
      if (!made.has(MountNum)) throw refuse(404, "not_found", "There is no such mount");
      const mount = mountOf(MountNum);
      made.delete(MountNum);
      tellMount(MountNum, "deleted", mount);
    },
    "POST /mountitems/{}/RotateOnAcquire": ({ nums: [slot], session, given: { MountDefNum, DegreesRotated } }) => {
      needs(session, "Setup");
      const item = [...made.values()].flatMap(({ slots }) => slots).find((one) => one.MountItemNum === slot);
      const ofLayout = layouts.get(MountDefNum)?.find((one) => one.ItemOrder === item?.ItemOrder);
      if (!ofLayout) throw refuse(409, "not_in_layout", "The layout has no such slot");
      for (const one of [item, ofLayout]) one.RotateOnAcquire = DegreesRotated;
      return item;
    },
    "GET /mountdefs/{}/Whole": ({ nums: [MountDefNum] }) => {
      const def = lists.MountDefs.find((one) => one.MountDefNum === MountDefNum);
      if (!def) throw refuse(404, "not_found", "There is no such layout");
      return { ...def, IsPhotoMount: false, Items: layouts.get(MountDefNum) };
    },
    "POST /mounts/Group": ({ session, given: { MountDefNum, GridColumns = 1, Slots, Unmounted = [], ...mount } }) => {
      for (const right of ["ImageCreate", "ImageEdit"]) needs(session, right);
      const images = [...Slots, ...Unmounted].map((one) => one && anyOf(one));
      if (images.some((one) => one && (one.PatNum !== mount.PatNum || one.MountItemNum)))
        throw refuse(409, "in_mount", "An image is in a mount already");
      const MountNum = nextMade();
      const def = lists.MountDefs.find((one) => one.MountDefNum === MountDefNum);
      const grid = { Width: 900, Height: 700, ToothNumbers: "" };
      const planned =
        layouts.get(MountDefNum) ??
        Slots.map((_, at) => ({
          ...grid,
          ItemOrder: at + 1,
          Xpos: (at % GridColumns) * grid.Width,
          Ypos: Math.floor(at / GridColumns) * grid.Height,
        }));
      made.set(MountNum, {
        mount: {
          ...mount,
          MountNum,
          ProvNum: null,
          Width: def?.Width ?? GridColumns * grid.Width,
          Height: def?.Height ?? Math.ceil(Slots.length / GridColumns) * grid.Height,
          ColorBack: def?.ColorBack ?? -16777216,
        },
        slots: planned.map((slot) => ({ ...slot, MountItemNum: MountNum * 100 + slot.ItemOrder })),
      });
      images.forEach((image, at) => {
        if (!image) return;
        const isIn = at < planned.length;
        const MountItemNum = MountNum * 100 + (isIn ? at + 1 : beside + at);
        put(image.DocNum, MountItemNum, ofMount(MountNum, image));
      });
      tellMount(MountNum, "created");
      return mountOf(MountNum);
    },
    "GET /imageadjustpresets": () => ({ Items: [...presets.values()], Next: null }),
    "GET /imageadjustpresets/{}": ({ nums: [number], answer }) => {
      const preset = presetOf(number);
      answer.setHeader("ETag", etagOf(preset));
      return preset;
    },
    "POST /imageadjustpresets": ({ session, given }) => {
      needs(session, "ImageAdjustPresets");
      const number = Math.max(0, ...presets.keys()) + 1;
      const preset = { ImageAdjustPresetNum: number, ItemOrder: number, IsHidden: false, ...given };
      presets.set(number, preset);
      tellPreset(number, "created");
      return preset;
    },
    "PUT /imageadjustpresets/{}": (asked) => {
      const preset = { ...seen(asked), ...asked.given };
      presets.set(preset.ImageAdjustPresetNum, preset);
      tellPreset(preset.ImageAdjustPresetNum, "updated");
      return preset;
    },
    "DELETE /imageadjustpresets/{}": (asked) => {
      const { ImageAdjustPresetNum } = seen(asked);
      presets.delete(ImageAdjustPresetNum);
      tellPreset(ImageAdjustPresetNum, "deleted");
    },
  };
}
