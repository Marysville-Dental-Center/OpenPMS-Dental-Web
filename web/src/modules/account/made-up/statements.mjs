// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for statements: those of the made-up accounts open, and new ones are made, drawn, changed and deleted. All of it is invented
// and lasts as long as this runs. No e-mail leaves.
import { pass } from "../../../../dev/world.mjs";

const cents = (amount) => Math.round(amount * 100) / 100;
const money = (amount) => amount.toFixed(2);
const shown = (day) => (day ? `${day.slice(5, 7)}/${day.slice(8, 10)}/${day.slice(0, 4)}` : "");
/** Only what a plain font has, and no sign that means something in a PDF. */
const safe = (text) =>
  String(text)
    .replace(/[^ -~]/g, "-")
    .replace(/[\\()]/g, " ");

/** `lines`: [x, y, size, text, bold]. */
function pdf(lines) {
  const text = lines
    .map(([x, y, size, words, isBold]) => `BT /F${isBold ? 2 : 1} ${size} Tf ${x} ${y} Td (${safe(words)}) Tj ET`)
    .join("\n");
  const parts = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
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
  return `${file}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${end}\n%%EOF\n`;
}

/** `entries`: those of the accounts, which change with the statements. */
export function statementAnswers({ entries, patients, codes, refuse, change }) {
  let last = 9900;
  const kept = new Map();
  const versions = new Map();
  const day = () => new Date().toLocaleDateString("en-CA");
  const tagOf = (number) => `"s${versions.get(number) ?? 1}"`;
  const entryOf = (number) => entries.find((one) => one.Statement?.StatementNum === number);
  function stored(text) {
    const number = Number(text);
    const entry = entryOf(number);
    if (!entry) throw refuse(404, "not_found", "No such statement");
    const own = kept.get(number);
    if (own) return own;
    const { Mode_ = "InPerson", IsSent = false, IsInvoice = false } = entry.Statement;
    const made = {
      StatementNum: number,
      PatNum: entry.PatNum,
      SuperFamily: null,
      DateSent: entry.Date,
      DateRangeFrom: null,
      DateRangeTo: entry.Date,
      Note: "Thank you for your visit.",
      NoteBold: "",
      Mode_,
      HidePayment: IsInvoice,
      SinglePatient: IsInvoice,
      Intermingled: false,
      IsSent,
      DocNum: IsSent ? number * 10 : null,
      IsReceipt: false,
      IsInvoice,
      IsInvoiceCopy: false,
      StatementType: "NotSet",
      ShowTransSinceBalZero: false,
      IsServiceDateView: false,
    };
    kept.set(number, made);
    return made;
  }
  function put(row, more) {
    Object.assign(row, more);
    versions.set(row.StatementNum, ++last);
    const entry = entryOf(row.StatementNum);
    entry.Date = row.DateSent;
    entry.Statement = {
      StatementNum: row.StatementNum,
      Mode_: row.Mode_,
      ...(row.IsSent && { IsSent: true }),
      ...(row.IsInvoice && { IsInvoice: true }),
    };
    change({ Type: "statement.updated", Resource: "statements", Key: row.StatementNum, PatNum: row.PatNum });
    return row;
  }
  function make({ PatNum, IsSinceBalZero, ...body }) {
    const StatementNum = ++last;
    entries.push({ Type: "Statement", PatNum, Date: day(), ProvNum: null, Statement: { StatementNum } });
    return put(stored(StatementNum), { Note: "", DocNum: null, DateRangeTo: day(), ...body });
  }
  const patientOf = ({ PatNum }) => patients.find((one) => one.PatNum === PatNum);

  function draw(row) {
    const { PatNum, DateRangeFrom, DateRangeTo } = row;
    const patient = patientOf(row);
    const family = patients.filter((one) => one.Guarantor === patient.Guarantor);
    const numbers = row.SinglePatient ? [PatNum] : family.map((one) => one.PatNum);
    const all = entries.filter((one) => numbers.includes(one.PatNum) && (one.Charge || one.Credit));
    const isIn = ({ Date: on }) => (!DateRangeFrom || on >= DateRangeFrom) && (!DateRangeTo || on <= DateRangeTo);
    const amountOf = (one) => (one.Charge ?? 0) - (one.Credit ?? 0);
    const before = all.filter((one) => DateRangeFrom && one.Date < DateRangeFrom);
    let balance = cents(before.reduce((sum, one) => sum + amountOf(one), 0));
    const lines = [
      [48, 730, 14, "Example practice", true],
      [430, 730, 16, row.IsInvoice ? "INVOICE" : row.IsReceipt ? "RECEIPT" : "STATEMENT", true],
      [430, 712, 10, shown(row.DateSent)],
      [48, 680, 10, `${patient.FName} ${patient.LName}`],
      [48, 640, 9, "Date", true],
      [130, 640, 9, "Description", true],
      [360, 640, 9, "Charges", true],
      [430, 640, 9, "Credits", true],
      [500, 640, 9, "Balance", true],
    ];
    let y = 622;
    const others = { Payment: "Payment", InsPayment: "Insurance payment", Adjustment: "Adjustment" };
    const words = ({ Type, Procedure }) =>
      Procedure
        ? (codes.find(({ CodeNum }) => CodeNum === Procedure.CodeNum)?.Descript ?? "Procedure")
        : (others[Type] ?? "Payment plan");
    if (DateRangeFrom) {
      lines.push([130, y, 9, "Balance Forward"], [500, y, 9, money(balance)]);
      y -= 16;
    }
    for (const one of all.filter(isIn).slice(-28)) {
      balance = cents(balance + amountOf(one));
      lines.push([48, y, 9, shown(one.Date)], [130, y, 9, words(one)], [500, y, 9, money(balance)]);
      if (one.Charge) lines.push([360, y, 9, money(one.Charge)]);
      if (one.Credit) lines.push([430, y, 9, money(one.Credit)]);
      y -= 16;
    }
    if (row.NoteBold) lines.push([48, y - 14, 10, row.NoteBold, true]);
    if (row.Note) lines.push([48, y - 30, 10, row.Note]);
    return pdf(lines);
  }

  function windowOf(row) {
    const { PatNum, LName, FName, Guarantor, Email = "" } = patientOf(row);
    const head = patients.find((one) => one.PatNum === Guarantor);
    return {
      Statement: { ...row, ETag: tagOf(row.StatementNum) },
      Patient: {
        PatNum,
        LName,
        FName,
        MiddleI: "",
        Preferred: "",
        Salutation: "",
        Email,
        ClinicNum: null,
        PriProv: 91,
        BillingType: null,
        Guarantor,
      },
      Guarantor: { PatNum: head.PatNum, LName: head.LName, FName: head.FName, MiddleI: "", Preferred: "" },
      SuperHead: null,
      Document: row.DocNum
        ? { DocNum: row.DocNum, FileName: `${row.DocNum}.pdf`, DateCreated: `${row.DateSent}T09:00:00-08:00` }
        : null,
      Covers: { PatNums: [PatNum] },
    };
  }

  return [
    [/^GET \/api\/v1\/statements\/(\d+)\/Edit$/, (_, __, number) => windowOf(stored(number))],
    [/^GET \/api\/v1\/workflow\/statements\/(\d+)\/pdf$/, (_, __, number) => draw(stored(number))],
    [
      /^GET \/api\/v1\/workflow\/statements\/(\d+)\/csv$/,
      (_, __, number) => `AccountNumber,Date,Balance\r\n${stored(number).PatNum},${stored(number).DateSent},0.00\r\n`,
    ],
    [
      /^GET \/api\/v1\/statements\/(\d+)\/EmailPreview$/,
      (_, __, number) => {
        const row = stored(number);
        const { FName, Email } = patientOf(row);
        return {
          StatementNum: row.StatementNum,
          PatNum: row.PatNum,
          EmailAddressNum: 1,
          IsSenderReady: true,
          FromAddress: "office@example.com",
          ToAddress: Email || "someone@example.com",
          Subject: "Your statement",
          BodyText: `Dear ${FName},\n\nyour statement is attached. Please call us with any question.`,
          HtmlType: "Regular",
          AttachmentName: "Statement.pdf",
        };
      },
    ],
    [/^POST \/api\/v1\/statements$/, (_, body) => make(body)],
    [
      /^POST \/api\/v1\/statements\/Invoice$/,
      (_, { PatNum }) =>
        make({
          PatNum,
          IsInvoice: true,
          HidePayment: true,
          SinglePatient: true,
          Note: "Payment is due within 30 days.",
        }),
    ],
    [
      /^POST \/api\/v1\/statements\/Limited$/,
      (_, { PatNum, PatNums }) =>
        make({ PatNum, StatementType: "LimitedStatement", SinglePatient: PatNums.length === 1 }),
    ],
    [
      /^PUT \/api\/v1\/statements\/(\d+)$/,
      ({ request }, body, number) => {
        const row = stored(number);
        if (request.headers["if-match"] !== tagOf(row.StatementNum))
          throw refuse(412, "precondition_failed", "Somebody else changed it");
        return put(row, body);
      },
    ],
    [
      /^POST \/api\/v1\/statements\/(\d+)\/Document$/,
      (_, __, number) => {
        const row = stored(number);
        if (row.DocNum) throw refuse(409, "has_document", "It has a document");
        return put(row, { DocNum: row.StatementNum * 10 });
      },
    ],
    [/^POST \/api\/v1\/statements\/(\d+)\/DeleteDocument$/, (_, __, number) => put(stored(number), { DocNum: null })],
    [
      /^POST \/api\/v1\/statements\/Delete$/,
      (_, { StatementNums }) => {
        // Billing answers for its own.
        if (!StatementNums.every(entryOf)) return pass;
        for (const number of StatementNums) {
          const entry = entryOf(number);
          entries.splice(entries.indexOf(entry), 1);
          change({ Type: "statement.deleted", Resource: "statements", Key: number, PatNum: entry.PatNum });
        }
        return { Deleted: StatementNums, DocumentsKept: [], NotDeleted: [] };
      },
    ],
    [
      /^POST \/api\/v1\/emailmessages\/Send$/,
      ({ user }, { PatNum, Subject, Attachments }) => {
        if (!Attachments?.some((one) => one.DocNum)) return pass;
        if (!user.has.includes("EmailSend"))
          throw refuse(403, "permission_denied", "Not authorized", { Permissions: ["EmailSend"] });
        return { EmailMessageNum: ++last, PatNum, Subject };
      },
    ],
  ];
}
