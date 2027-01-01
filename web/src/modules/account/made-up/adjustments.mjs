// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for adjustments: those of the made-up accounts can be opened, changed and deleted, and new ones entered. All of it is
// invented and lasts as long as this runs.
import { pass } from "../../../../dev/world.mjs";
import { isOfTransfer } from "./payments.mjs";

const cents = (amount) => Math.round(amount * 100) / 100;
const sum = (amounts) => cents(amounts.reduce((all, one) => all + (one ?? 0), 0));
const yesOrNo = [
  { value: "Yes", label: "OK" },
  { value: "No", label: "Cancel" },
];

/** `entries`: those of the accounts, which change with the adjustments. */
export function adjustmentAnswers({ entries, patients, codes, refuse, change }) {
  let last = 9500;
  const versions = new Map();
  const find = (number) => entries.find((one) => one.Adjustment?.AdjNum === Number(number));
  const stored = (number) => {
    const entry = find(number);
    if (!entry) throw refuse(404, "not_found", "No such adjustment");
    return entry;
  };
  const tagOf = (number) => `"a${versions.get(Number(number)) ?? 1}"`;
  const amountOf = (one) => cents((one.Charge ?? 0) - (one.Credit ?? 0));
  const procedureOf = (ProcNum) => entries.find((one) => one.Procedure?.ProcNum === ProcNum);
  const rowOf = (one) => ({
    AdjNum: one.Adjustment.AdjNum,
    PatNum: one.PatNum,
    AdjDate: one.Date,
    AdjAmt: amountOf(one),
    AdjType: one.Adjustment.AdjType,
    ProvNum: one.ProvNum,
    AdjNote: one.Adjustment.AdjNote ?? "",
    ProcNum: one.ProcNums?.[0] ?? null,
    ProcDate: procedureOf(one.ProcNums?.[0])?.Date ?? one.Date,
    DateEntry: one.Date,
    ClinicNum: null,
    StatementNum: null,
  });

  /** Of a procedure, without the adjustment with that number. */
  function figures(ProcNum, AdjNum) {
    const one = procedureOf(ProcNum);
    if (!one) throw refuse(404, "not_found", "No such procedure");
    const { CodeNum, ToothNum = "", Surf = "", Breakdown } = one.Procedure;
    const Adjusted = sum(
      entries
        .filter((other) => other.Adjustment && other.Adjustment.AdjNum !== AdjNum && other.ProcNums?.includes(ProcNum))
        .map(amountOf),
    );
    const { InsPaid, InsEst, WriteOff, PatPaid: PatientPaid } = Breakdown;
    return {
      ProcNum,
      ProcDate: one.Date,
      ProcStatus: "C",
      ProvNum: one.ProvNum,
      ClinicNum: null,
      CodeNum,
      ToothNum,
      Surf,
      Fee: one.Charge,
      WriteOff,
      InsPaid,
      InsEst,
      Adjusted,
      PatientPaid,
      PatientPortion: cents(one.Charge - WriteOff - InsPaid - InsEst - PatientPaid + Adjusted),
    };
  }

  function windowOf(PatNum, entry, ProcNum) {
    const patient = patients.find((one) => one.PatNum === PatNum);
    if (!patient) throw refuse(404, "not_found", "No such patient");
    const person = ({ PatNum: number, LName, FName, Guarantor, PatStatus }) => ({
      PatNum: number,
      LName,
      FName,
      MiddleI: "",
      Preferred: "",
      Guarantor,
      PriProv: 91,
      ClinicNum: null,
      PatStatus,
      IsInFamily: true,
      IsInSuperFamily: false,
      IsMerged: false,
    });
    const AdjNum = entry?.Adjustment.AdjNum;
    const on = ProcNum ?? entry?.ProcNums?.[0];
    // The late fee of 950 has a payment on it.
    const paid = entry?.Adjustment.PatPaid;
    const numbers = [...new Set([PatNum, patient.Guarantor])];
    return {
      PatNum,
      Adjustment: entry ? rowOf(entry) : null,
      RowETag: entry ? tagOf(AdjNum) : null,
      Procedure: on ? figures(on, AdjNum) : null,
      Splits: paid ? [{ SplitNum: 2902, PayNum: 2202, DatePay: entry.Date, ProvNum: entry.ProvNum, Amount: paid }] : [],
      PayPlanNums: [],
      IsGuarantorInCollections: patient.Guarantor === 950,
      Patients: patients.filter((one) => numbers.includes(one.PatNum)).map(person),
      Covers: { PatNums: [PatNum] },
    };
  }

  const needs = ({ user }, ...permissions) => {
    if (!permissions.some((one) => user.has.includes(one)))
      throw refuse(403, "permission_denied", "Not authorized", { Permissions: permissions });
  };
  /** Asks as the API does. "No" to it is a plain no. */
  const question = (code, text, Answers = {}) => {
    if (Answers[code] === "Yes") return;
    if (Answers[code] === "No") throw refuse(409, "cancelled", "Canceled");
    throw refuse(409, "question", "A question", { question: { code, text, choices: yesOrNo } });
  };
  function check(row, AdjNum, { Answers }) {
    if (row.ProcNum && row.AdjAmt < 0 && figures(row.ProcNum, AdjNum).PatientPortion + row.AdjAmt < 0)
      question("overpaid_procedure", "Remaining amount is negative.  Continue?", Answers);
  }
  function write(entry, row) {
    versions.set(row.AdjNum, ++last);
    Object.assign(entry, {
      PatNum: row.PatNum,
      Date: row.AdjDate,
      ProvNum: row.ProvNum,
      Charge: Math.max(0, row.AdjAmt),
      Credit: Math.max(0, -row.AdjAmt),
      ProcNums: row.ProcNum ? [row.ProcNum] : [],
    });
    Object.assign(entry.Adjustment, { AdjNum: row.AdjNum, AdjType: row.AdjType, AdjNote: row.AdjNote });
    entries.sort((one, other) => one.Date.localeCompare(other.Date));
    return rowOf(entry);
  }
  const tell = (what, { AdjNum, PatNum }) =>
    change({ Type: `adjustment.${what}`, Resource: "adjustments", Key: AdjNum, PatNum });
  const isSeen = ({ request }, number) => {
    if (request.headers["if-match"] !== tagOf(number))
      throw refuse(412, "precondition_failed", "Somebody else changed it");
  };

  return [
    [
      /^GET \/api\/v1\/adjustments\/NewEdit$/,
      (_, query) => windowOf(Number(query.get("PatNum")), null, Number(query.get("ProcNum")) || null),
    ],
    [
      /^GET \/api\/v1\/adjustments\/(\d+)\/Edit$/,
      (_, query, number) => {
        const entry = stored(number);
        return windowOf(entry.PatNum, entry, Number(query.get("ProcNum")) || null);
      },
    ],
    [
      /^POST \/api\/v1\/adjustments$/,
      (session, { Answers, PercentOfFee, IsFromCollections, ...row }) => {
        needs(session, "AdjustmentCreate", "AdjustmentEditZero");
        check(row, null, { Answers });
        const entry = { Type: "Adjustment", Adjustment: {} };
        entries.push(entry);
        const made = write(entry, { ...row, AdjNum: ++last });
        tell("created", made);
        return made;
      },
    ],
    [
      /^PUT \/api\/v1\/adjustments\/(\d+)$/,
      (session, { Answers, PercentOfFee, ...changes }, number) => {
        needs(session, "AdjustmentEdit");
        const entry = stored(number);
        isSeen(session, number);
        const row = { ...rowOf(entry), ...changes };
        check(row, row.AdjNum, { Answers });
        const now = write(entry, row);
        tell("updated", now);
        return now;
      },
    ],
    [
      /^DELETE \/api\/v1\/adjustments\/(\d+)$/,
      (session, _, number) => {
        needs(session, "AdjustmentEdit");
        const entry = stored(number);
        isSeen(session, number);
        if (entry.Adjustment.PatPaid) throw refuse(409, "has_splits", "A payment split is attached");
        entries.splice(entries.indexOf(entry), 1);
        tell("deleted", { AdjNum: Number(number), PatNum: entry.PatNum });
      },
    ],
    [
      /^GET \/api\/v1\/accountmodules\/(\d+)\/Charges$/,
      (_, query, number) => {
        if (isOfTransfer(query)) return pass;
        const PatNum = Number(number);
        const Charges = entries
          .filter((one) => one.PatNum === PatNum && one.Procedure)
          .map((one) => {
            const of = figures(one.Procedure.ProcNum, null);
            return {
              Type: "Procedure",
              ProcNum: of.ProcNum,
              Date: one.Date,
              PatNum,
              ProvNum: one.ProvNum,
              ClinicNum: null,
              AmountOriginal: of.Fee,
              AmountAvailable: cents(of.Fee + of.Adjusted - of.PatientPaid),
              LeftAttached: of.PatientPortion,
              Left: Math.max(0, of.PatientPortion),
              Splits: [],
              OnPlans: [],
              Procedure: {
                ...of,
                Descript: codes.find(({ CodeNum }) => CodeNum === of.CodeNum)?.Descript ?? "",
                Tax: 0,
                WriteOffEst: 0,
                IsOrthoLinked: of.ProcNum === 2006,
              },
            };
          });
        return {
          PatNum,
          Scope: query.get("Scope") ?? "Patient",
          IsTransfer: false,
          Charges,
          SettledLeftOut: 0,
          Credits: [],
          ClaimPaysAsTotal: [],
          Unearned: [],
          Problems: [],
          CanTransfer: null,
          CanTransferFifo: null,
          Patients: [],
          Covers: { PatNums: [PatNum] },
        };
      },
    ],
  ];
}
