// SPDX-License-Identifier: AGPL-3.0-or-later
// What the made-up web server does with one sheet: reads it whole, saves it, deletes it. A signed one is locked, as the API has it.
import { moment } from "../../overview/made-up/overview.mjs";

const isBox = ({ FieldType }) => FieldType === "SigBox" || FieldType === "SigBoxPractice";
const isSigned = ({ FieldValue }) => (FieldValue ?? "").length > 1;

/** `store` is that of forms.mjs: { sheets, keep, gridsOf, lastInQueue, tell }. */
export function fillingAnswers({ sheets, keep, gridsOf, lastInQueue, tell }, refuse) {
  const find = (number) => {
    const one = sheets.get(number);
    if (!one) throw refuse(404, "not_found", "There is no such sheet");
    return one;
  };
  const etagOf = (one) => `"${one.Sheet.SheetNum}-${one.version}"`;
  const wholeOf = (one) => {
    const Grids = gridsOf(one);
    return {
      etag: etagOf(one),
      body: {
        Sheet: one.Sheet,
        // What was signed is nobody's to read: the place says only that it is there.
        Fields: one.Fields.map((field) => (isBox(field) && isSigned(field) ? { ...field, FieldValue: "0" } : field)),
        Signatures: one.Fields.filter(isBox).map((field) => ({
          SheetFieldNum: field.SheetFieldNum,
          IsSigned: isSigned(field),
          Valid: isSigned(field) ? true : null,
        })),
        ...(Grids.length > 0 && { Grids }),
      },
    };
  };
  const sameVersion = (one, { request }) => {
    const given = request.headers["if-match"];
    if (given !== etagOf(one)) throw refuse(412, "precondition_failed", "Changed by somebody else");
  };
  const sign = (field, { Signature }, user) => {
    if (!Signature) return field;
    if (Signature.Clear) return { ...field, FieldValue: "", DateTimeSig: null, UserSigned: null };
    if (field.IsSigProvRestricted && !user.ProvNum)
      throw refuse(403, "providers_only", "Only a provider can sign here");
    return { ...field, FieldValue: "0signed", DateTimeSig: moment("2026-12-31T10:00") };
  };

  function save({ given, session, ...asked }) {
    const { SheetNum, Sheet, Fields, ClearSignatures, ToKiosk, InKiosk } = given;
    const user = session.user;
    if (InKiosk && ClearSignatures) throw refuse(409, "signed", "The sheet is signed");
    if (InKiosk && Fields?.some(({ Signature }) => Signature?.Digital || Signature?.SignerUserNum))
      throw refuse(422, "not_in_kiosk", "A patient signs by hand, and alone");
    if (!SheetNum) {
      const one = keep(
        {
          Sheet,
          Fields: Fields.map(({ Signature, ...field }) => sign({ FieldValue: "", ...field }, { Signature }, user)),
        },
        ToKiosk ? { ShowInTerminal: lastInQueue(Sheet.PatNum) + 1 } : {},
      );
      tell("sheet.created", one.Sheet);
      return wholeOf(one);
    }
    const one = find(SheetNum);
    sameVersion(one, asked);
    if (Fields) {
      const sent = new Map(Fields.map((field) => [field.SheetFieldNum, field]));
      const isOther = ({ SheetFieldNum, FieldValue }) => {
        const value = sent.get(SheetFieldNum)?.FieldValue;
        return value !== undefined && value !== FieldValue;
      };
      const hasOther = one.Fields.some(isOther) || Fields.some(({ SheetFieldNum }) => !SheetFieldNum);
      const wasSigned = one.Fields.some((field) => isBox(field) && isSigned(field));
      if (wasSigned && hasOther && !ClearSignatures) throw refuse(409, "signed", "The sheet is signed");
      if (one.Fields.some((field) => !sent.has(field.SheetFieldNum) && field.FieldType !== "Drawing"))
        throw refuse(422, "fields_missing", "Fields are missing");
      const kept = one.Fields.filter((field) => sent.has(field.SheetFieldNum)).map((field) => {
        const { Signature, ...changes } = sent.get(field.SheetFieldNum);
        const now = wasSigned && hasOther && isBox(field) ? { ...field, FieldValue: "", DateTimeSig: null } : field;
        return sign({ ...now, ...changes }, { Signature }, user);
      });
      const added = Fields.filter(({ SheetFieldNum }) => !SheetFieldNum);
      one.Fields = [
        ...kept,
        ...added.map((field, at) => ({ ...field, SheetFieldNum: SheetNum * 1000 + one.version * 50 + at })),
      ];
    }
    Object.assign(one.Sheet, Sheet, { DateTSheetEdited: moment("2026-12-31T10:00") });
    if (ToKiosk) one.Sheet.ShowInTerminal = lastInQueue(one.Sheet.PatNum) + 1;
    one.version += 1;
    tell("sheet.updated", one.Sheet);
    return wholeOf(one);
  }

  return async (asked) => {
    const [, number, rest] = /^\/sheets\/(\d+)(\/Whole)?$/.exec(asked.path) ?? [];
    if (asked.name === "POST /sheets/Save") return save(asked);
    // That a PDF was made of one.
    if (asked.name === "POST /sheets/Log") return { body: {} };
    if (!number) return undefined;
    const one = find(Number(number));
    if (asked.method === "GET") return rest ? wholeOf(one) : { body: one.Sheet, etag: etagOf(one) };
    if (asked.method !== "DELETE") return undefined;
    sameVersion(one, asked);
    one.Sheet = { ...one.Sheet, IsDeleted: true, ShowInTerminal: 0 };
    one.version += 1;
    tell("sheet.updated", one.Sheet);
    return { body: {} };
  };
}
