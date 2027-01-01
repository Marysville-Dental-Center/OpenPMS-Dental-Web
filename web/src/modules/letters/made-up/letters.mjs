// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up letters, labels and Word templates, for the made-up web server (answers.mjs) and the tests. What is saved it remembers until it ends.
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";

const category = { letters: 761, folder: 762 };
const def = (DefNum, Category, ItemName) => ({
  DefNum,
  Category,
  ItemOrder: 90,
  ItemName,
  ItemValue: "",
  ItemColor: -1,
  IsHidden: false,
});
export const lists = {
  Defs: [
    def(category.letters, "LetterMergeCats", "To patients"),
    def(763, "LetterMergeCats", "To referrals"),
    def(category.folder, "ImageCats", "Letters"),
  ],
  Referrals: [
    { ReferralNum: 7611, LName: "Pattern", FName: "Dana", MName: "", Title: "DDS", IsHidden: false },
    {
      ReferralNum: 7612,
      LName: "Specimen Surgery of a Very Long Made-up Name",
      FName: "",
      MName: "",
      Title: "",
      IsHidden: false,
    },
  ],
  LetterMerges: [
    merge(771, "Welcome", category.letters, "welcome.docx", category.folder),
    merge(772, "An older one", category.letters, "older.doc", null),
    merge(773, "Thank you", 763, "gone.docx", null),
  ],
};
function merge(LetterMergeNum, Description, Category, TemplateName, ImageFolder) {
  const Fields = ["FName", "LName", "Address", "Salutation", "NextSchedAppt", "referral.LName"];
  return { LetterMergeNum, Description, Category, TemplateName, DataFileName: "", ImageFolder, Fields };
}

// ---- The template ----------------------------------------------------------------------------------------------------------------------

/** A zip whose parts stand there as they are, unpacked. */
function zip(parts) {
  const files = [];
  const list = [];
  let start = 0;
  for (const [name, text] of Object.entries(parts)) {
    const [title, bytes] = [Buffer.from(name), Buffer.from(text)];
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt32LE(crc32(bytes), 10);
    shared.writeUInt32LE(bytes.length, 14);
    shared.writeUInt32LE(bytes.length, 18);
    shared.writeUInt16LE(title.length, 22);
    const line = Buffer.alloc(46);
    line.writeUInt32LE(0x02014b50, 0);
    shared.copy(line, 6);
    line.writeUInt32LE(start, 42);
    files.push(Buffer.from([0x50, 0x4b, 3, 4]), shared, title, bytes);
    list.push(line, title);
    start += 30 + title.length + bytes.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(parts).length, 8);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(Buffer.concat(list).length, 12);
  end.writeUInt32LE(start, 16);
  return Buffer.concat([...files, ...list, end]);
}
const words = (text) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const field = (name) =>
  `<w:fldSimple w:instr=" MERGEFIELD ${name} "><w:r><w:rPr><w:b/></w:rPr><w:t>«${name}»</w:t></w:r></w:fldSimple>`;
const paragraph = (...runs) => `<w:p>${runs.join("")}</w:p>`;
const office = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
export const template = zip({
  "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${office}"/></Types>`,
  "_rels/.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  "word/settings.xml": `<?xml version="1.0" encoding="UTF-8"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:mailMerge><w:mainDocumentType w:val="formLetters"/><w:dataSource r:id="rId1"/></w:mailMerge></w:settings>`,
  "word/_rels/settings.xml.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/mailMergeSource" Target="file:///C:\\\\Made-up\\\\data.txt" TargetMode="External"/></Relationships>`,
  "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${[
    paragraph(field("FName"), words(" "), field("LName")),
    paragraph(field("Address")),
    paragraph(),
    paragraph(words("Dear "), field("Salutation"), words(",")),
    paragraph(words("welcome to our made-up practice. Your next visit is at "), field("NextSchedAppt"), words(".")),
    paragraph(words("Best regards to "), field("RefLName"), words(" and "), field("Nobody")),
  ].join("")}</w:body></w:document>`,
});

// ---- What is there ---------------------------------------------------------------------------------------------------------------------

const hash = (sign) => sign.repeat(64);
const letter = (DocNum, Description, DateCreated, more) => ({
  DocNum,
  PatNum: 912,
  DateCreated,
  Description,
  ProvNum: 1,
  UserNum: 1,
  FileName: `DemoInes${DocNum}.docx`,
  Status: "Current",
  ChartLetterHash: hash("a"),
  IsSigned: false,
  ETag: '"1"',
  File: "Match",
  FileHash: hash("a"),
  Valid: null,
  Signature: "",
  SigIsTopaz: false,
  Note: "",
  ...more,
});
const line = (FieldValue, YPos) => ({
  FieldType: "OutputText",
  FieldName: "misc",
  FieldValue,
  FontSize: 12,
  FontName: "Microsoft Sans Serif",
  FontIsBold: false,
  XPos: 25,
  YPos,
  Width: 300,
  Height: 19,
  GrowthBehavior: "None",
  TextAlign: "Left",
  ItemColor: -16777216,
});
const label = (...lines) => ({
  Sheet: { SheetType: "LabelPatient", PatNum: 912, Width: 108, Height: 346, IsLandscape: true, FontSize: 12 },
  Fields: lines.map((text, at) => ({
    ...line(text, 20 + at * 20),
    FieldName: text.startsWith("BDay") ? "birthdate" : "misc",
  })),
  Grids: [],
});
const paper = (PatNum) => ({
  Sheet: { SheetType: "PatientLetter", Description: "Patient Letter", PatNum, Width: 850, Height: 1100, FontSize: 10 },
  Fields: ["Made-up Dental", "Ines Demo", "Dear Ines:", "letter text"].map((text, at) => ({
    ...line(text, 100 + at * 50),
    XPos: 100,
    Width: 600,
  })),
  Grids: [],
});
const labels = {
  LabelPatientMail: ["Ines Demo", "12 Example Street", "Sampletown, CA 90000"],
  LabelPatientLFAddress: ["Demo, Ines", "12 Example Street", "Sampletown, CA 90000"],
  LabelPatientLFPatNum: ["Demo, Ines", "PatNum: 912"],
  LabelPatientRadiograph: ["Demo, Ines", "BDay: 4/3/1984", "Date: 12/31/2026", "EXAM"],
  LabelCarrier: ["Invented Dental Insurance", "PO Box 1", "Sampletown, CA 90000"],
  LabelReferral: ["Dana Pattern, DDS", "3 Example Court", "Sampletown, CA 90000"],
};

/** `{ "GET /a/{}": (asked) => ({ body, etag }) }`. `asked.number` is the one in the address. */
export function makeLetters({ today, refuse, change }) {
  const letters = new Map(
    [
      // It stands in Communication too.
      letter(901, "Referral to Dr. Sample", "2026-12-17T22:30:00Z"),
      letter(7801, "Referral to Dr. Pattern", "2026-11-03T18:00:00Z", { IsSigned: true, Valid: true }),
      letter(7802, "Insurance appeal", "2026-10-12T17:00:00Z", { Status: "Superseded" }),
      letter(7803, "Insurance appeal", "2026-10-13T17:00:00Z", { File: "Changed", FileHash: hash("b"), ETag: '"4"' }),
    ].map((one) => [one.DocNum, one]),
  );
  let last = 7803;
  const shown = (one) => ({ body: one, etag: one.ETag });
  const find = (DocNum) => {
    const one = letters.get(DocNum);
    if (!one) throw refuse(404, "not_found", "Not found");
    return one;
  };
  const current = (DocNum, request) => {
    const one = find(DocNum);
    if (one.Status !== "Current") throw refuse(409, "not_current", "Not the current version");
    if (request && request.headers["if-match"] !== one.ETag) throw refuse(412, "changed", "Changed meanwhile");
    return one;
  };
  const keep = (one) => {
    letters.set(one.DocNum, one);
    change({ type: "document.updated", entity: "document", number: one.DocNum, PatNum: one.PatNum });
    return shown(one);
  };
  const next = ({ ETag }) => `"${Number(ETag.slice(1, -1)) + 1}"`;
  /** The templates in the folder, each with the sum of what it was last. */
  const files = new Map(
    lists.LetterMerges.map(({ TemplateName }) => [TemplateName, createHash("sha256").update(template).digest("hex")]),
  );
  const merges = new Map(
    lists.LetterMerges.map(({ Fields, ...one }) => [
      one.LetterMergeNum,
      { body: { ...one, Fields: Fields.map((FieldName, at) => ({ FieldNum: 8000 + at, FieldName })) }, etag: '"1"' },
    ]),
  );
  const whole = (number) => {
    const one = merges.get(Number(number));
    if (!one) throw refuse(404, "not_found", "Not found");
    return one;
  };
  return {
    "GET /practicefiles/File": ({ query }) => {
      if (query.get("Folder") !== "LetterTemplates") return undefined;
      if (query.get("Name") === "gone.docx") throw refuse(404, "file_missing", "The file is missing");
      return { bytes: template, type: "application/octet-stream" };
    },
    "GET /practicefiles": () => ({
      body: { Items: [...files.keys()].toSorted().map((Name) => ({ Name, Size: 1, ModifiedAt: null })) },
    }),
    "POST /practicefiles/Files": ({ body: { About } }) => {
      const stored = files.get(About.Name);
      if (stored !== undefined && !About.Replaces) throw refuse(409, "name_in_use", "The name is in use");
      if (stored !== undefined && About.Replaces !== stored) throw refuse(409, "file_changed", "Changed meanwhile");
      files.set(About.Name, About.Sha256);
      return { body: { Name: About.Name, Size: 1, ModifiedAt: null } };
    },
    "GET /lettermerges/{}/Whole": ({ number }) => whole(number),
    "POST /lettermerges/Save": ({ body, request }) => {
      const before = body.LetterMergeNum ? whole(body.LetterMergeNum) : null;
      if (before && request.headers["if-match"] !== before.etag) throw refuse(412, "precondition_failed", "Changed");
      const LetterMergeNum = before ? body.LetterMergeNum : 790 + merges.size;
      const Fields = body.Fields.map(
        (one, at) =>
          before?.body.Fields.find((row) => row.FieldNum === one.FieldNum) ?? {
            ...one,
            FieldNum: 9000 + at,
            LetterMergeNum,
          },
      );
      const version = before ? `"${Number(before.etag.slice(1, -1)) + 1}"` : '"1"';
      merges.set(LetterMergeNum, { body: { ...before?.body, ...body, LetterMergeNum, Fields }, etag: version });
      change({ Type: "lettermerge.updated", Resource: "lettermerges", Key: LetterMergeNum, PatNum: null });
      return whole(LetterMergeNum);
    },
    "DELETE /lettermerges/{}": ({ number, request }) => {
      if (request.headers["if-match"] !== whole(number).etag) throw refuse(412, "precondition_failed", "Changed");
      merges.delete(number);
      change({ Type: "lettermerge.deleted", Resource: "lettermerges", Key: number, PatNum: null });
      return { body: undefined };
    },
    "GET /lettermerges/{}/Data": () => ({
      body: {
        Values: [
          { FieldName: "FName", Value: "Ines" },
          { FieldName: "LName", Value: "Demo" },
          { FieldName: "Address", Value: "12 Example Street" },
          { FieldName: "Salutation", Value: "" },
          { FieldName: "NextSchedAppt", Value: "2027-01-12T17:00:00Z" },
          { FieldName: "referral.LName", Value: "Pattern" },
        ],
      },
    }),
    "GET /documents/ChartLetters": ({ query }) => ({
      body: {
        Items: [...letters.values()].filter(
          (one) =>
            one.PatNum === Number(query.get("PatNum")) && (query.get("History") === "true" || one.Status === "Current"),
        ),
      },
    }),
    "POST /documents/ChartLetters": ({ body }) => {
      last += 1;
      // The made-up web server gives what describes the file alone.
      const { Description, PatNum } = body.Letter ?? body;
      return keep(letter(last, Description, `${today}T17:08:00Z`, { PatNum }));
    },
    "GET /documents/{}/ChartLetter": ({ number }) => shown(find(number)),
    "PUT /documents/{}/ChartLetter": ({ number, body, request }) => {
      const one = current(number, request);
      const { Strokes, BoxWidth: _, BoxHeight: __, Clear, ...fields } = body;
      if (Strokes && one.File !== "Match") throw refuse(409, "file_changed", "The file was changed");
      return keep({
        ...one,
        ...fields,
        ...(Strokes && { IsSigned: true, Valid: true }),
        ...(Clear && { IsSigned: false, Valid: null }),
        ETag: next(one),
      });
    },
    "DELETE /documents/{}/ChartLetter": ({ number, request }) => {
      const one = current(number, request);
      keep({ ...one, Status: "Deleted", ETag: next(one) });
      return { body: undefined };
    },
    "POST /documents/{}/ChartLetter/LogMismatch": () => ({ body: undefined }),
    "POST /documents/{}/ChartLetter/Versions": ({ number }) => {
      const one = current(number);
      keep({ ...one, Status: "Superseded", ETag: next(one) });
      last += 1;
      return keep({
        ...one,
        DocNum: last,
        File: "Match",
        FileHash: hash("c"),
        ChartLetterHash: hash("c"),
        IsSigned: false,
        Valid: null,
        ETag: '"1"',
      });
    },
    "GET /patients/{}/Referrals": ({ number }) => ({
      body: {
        PatNum: number,
        RefAttaches: [
          { RefAttachNum: 7621, ReferralNum: 7611, PatNum: number, RefType: "RefFrom", ETag: '"1"' },
          { RefAttachNum: 7622, ReferralNum: 7612, PatNum: number, RefType: "RefTo", ETag: '"1"' },
        ],
        Procedures: [],
        Slips: [],
        PriProv: 1,
        LastVisitProvNum: null,
        Covers: {},
      },
    }),
    "GET /patplans/Summary": () => ({
      body: { Items: [{ Carrier: { CarrierNum: 7631, CarrierName: "Invented Dental Insurance" } }] },
    }),
    "POST /sheets/Fill": ({ body }) => {
      if (body?.BuiltIn === "PatientLetter" || body?.BuiltIn === "ReferralLetter") return { body: paper(body.PatNum) };
      // The practice's own label, of Setup's layouts.
      const lines = labels[body?.SheetDefNum === 9505 ? "LabelPatientMail" : body?.BuiltIn];
      return lines && { body: label(...lines) };
    },
    "POST /sheets/FillMany": ({ body }) => ({
      body: { Sheets: body.PatNums.map((RecordNum) => ({ RecordNum, ...paper(RecordNum) })), LeftOut: [] },
    }),
  };
}

/** Finds the route of an address: a number in it stands as {}. */
export function routeOf(routes, method, path) {
  const number = /\/(\d+)(?=\/|$)/.exec(path)?.[1];
  const route = routes[`${method} ${number ? path.replace(`/${number}`, "/{}") : path}`];
  return route && { route, number: Number(number) };
}
