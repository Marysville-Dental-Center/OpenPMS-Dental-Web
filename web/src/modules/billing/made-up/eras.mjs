// SPDX-License-Identifier: AGPL-3.0-or-later
// ERAs with their claims, and what is entered of them: made up. Number 700 is the one that the pages show.
import { before } from "./claims.mjs";

const cents = (amount) => Math.round(amount * 100) / 100;
const sum = (rows, name) => cents(rows.reduce((all, one) => all + one[name], 0));

export function eraAnswers(today, Refusal, onPayment, notOurs) {
  /** As the real server: what a row becomes is decided there. */
  const withoutStatus = (body) => {
    if (JSON.stringify(body).includes('"Status":')) throw new Refusal(400, "validation_failed", "Status: not_for_era");
  };
  const row = (EtransNum, back, PatientName, PayerName, Status, InsPaid, TransRefNum, ControlId, Note = "") => ({
    EtransNum,
    PayerName,
    TransRefNum,
    InsPaid,
    ControlId,
    PaymentMethodCode: TransRefNum.startsWith("EFT") ? "ACH" : InsPaid === 0 ? "NON" : "CHK",
    PatientName,
    Status,
    AutoProcessed: "None",
    UnknownAmounts: [],
    Unreadable: null,
    DateTimeTrans: `${before(today, back)}T07:10:00-08:00`,
    Note,
    ClinicNums: [],
  });
  let eras = [
    row(690, 6, "Specimen, Finn", "Sample Insurance", "Finalized", 310, "88117001", "000040811"),
    row(691, 5, "(6)", "Sample Insurance", "NotFinalized", 873.2, "88118412", "000041002"),
    row(692, 4, "(4)", "Example Dental", "Partial", 512, "EFT 7728833", "000038702"),
    row(693, 3, "Model, Carla", "Pattern Mutual", "Unprocessed", 0, "", "000012071", "Denied, no payment"),
    row(694, 3, "(2)", "Example Dental", "NotFinalized", 244, "EFT 7729540", "000038760", "Waits for the money"),
    row(695, 2, "(12)", "Sample Insurance", "Unprocessed", 2310.75, "88119869", "000041149"),
    row(696, 1, "(5)", "Pattern Mutual", "Unprocessed", 618, "EFT 5501877", "000012096"),
    row(697, 1, "Test, Gina", "Example Dental", "Unprocessed", 140, "EFT 7730021", "000038811"),
    row(700, 1, "(8)", "Sample Insurance", "Partial", 1205.4, "88120455", "000041207", "One claim without a match"),
  ];

  const procedure = (SegmentIndex, CodeBilled, Fee, Paid, more = {}) => {
    const { Deductible = 0, PatientPortion = 0 } = more;
    const Writeoff = cents(Fee - Paid - Deductible - PatientPortion);
    const adjustment = (Code, Amount, Reason, IsDeductible = false) => ({
      Group: { Code, Descript: Code === "CO" ? "Contractual Obligations" : "Patient Responsibility" },
      Reason: { Code: Reason[0], Descript: Reason[1] },
      Amount,
      IsDeductible,
      UnknownAmounts: [],
    });
    return {
      SegmentIndex,
      ProcNum: SegmentIndex + 1000,
      Procedure: null,
      CodeAdjudicated: CodeBilled,
      CodeBilled,
      Fee,
      Paid,
      PreauthEstimate: 0,
      PatientResponsibility: cents(Deductible + PatientPortion),
      PatientPortion,
      Deductible,
      Writeoff,
      Allowed: cents(Paid + Deductible + PatientPortion),
      DateServiceFrom: before(today, 15),
      DateServiceTo: before(today, 15),
      PlanNum: null,
      Ordinal: null,
      Adjustments: [
        ...(Writeoff ? [adjustment("CO", Writeoff, ["45", "Contract price"])] : []),
        ...(Deductible ? [adjustment("PR", Deductible, ["1", "Deductible"], true)] : []),
        ...(PatientPortion ? [adjustment("PR", PatientPortion, ["2", "Coinsurance"])] : []),
      ],
      Remarks: [],
      Supplemental: [],
      UnknownAmounts: [],
    };
  };
  const claim = (at, LName, FName, PatNum, back, Procedures, state) => {
    const ClaimNum = 48800 + at;
    const day = before(today, back);
    return {
      ClpSegmentIndex: at * 10,
      ProviderNpi: "1000000004",
      ControlNumber: state === "None" ? "" : `${ClaimNum}`,
      PayerControlNumber: `P${7000 + at}`,
      Status: { Code: "1", Descript: "Processed, primary" },
      IsPreauth: false,
      IsReversal: false,
      Fee: sum(Procedures, "Fee"),
      Paid: sum(Procedures, "Paid"),
      PreauthEstimate: 0,
      PatientResponsibility: sum(Procedures, "PatientResponsibility"),
      PatientPortion: sum(Procedures, "PatientPortion"),
      Deductible: sum(Procedures, "Deductible"),
      Writeoff: sum(Procedures, "Writeoff"),
      Allowed: sum(Procedures, "Allowed"),
      Patient: { LName, FName, MiddleName: "", Suffix: "", SubscriberId: "", SubscriberIdKind: "" },
      Subscriber: { LName: "", FName: "", MiddleName: "", Suffix: "", SubscriberId: "", SubscriberIdKind: "" },
      DateServiceFrom: day,
      DateServiceTo: day,
      DatePayerReceived: null,
      Adjustments: [],
      Adjudication: [],
      Supplemental: [],
      Procedures,
      SplitWith: [],
      MatchKind: state === "None" ? "None" : state === "Yes" ? "Attached" : "Found",
      Claim:
        state === "None" ? null : matched(ClaimNum, PatNum, day, sum(Procedures, "Fee"), state === "Yes" ? "R" : "S"),
      DoNamesDiffer: state === "None" ? null : false,
      IsEntered: state === "Yes",
      NotEnteredPaid: 0,
      MayBeEntered: false,
      IsSupplemental: false,
      CarcHolds: [],
      UnknownAmounts: [],
    };
  };
  const matched = (ClaimNum, PatNum, DateService, ClaimFee, ClaimStatus) => ({
    ClaimNum,
    PatNum,
    ClinicNum: null,
    ClaimType: "P",
    ClaimStatus,
    DateService,
    ClaimFee,
    PlanNum: 31,
    CarrierName: "Sample Insurance",
  });
  let claims = [
    claim(1, "Demo", "Ines", 912, 16, [procedure(11, "EX001", 240, 152, { PatientPortion: 38 })], "Yes"),
    claim(3, "Test", "Gina", 533, 16, [procedure(31, "EX002", 180, 140)], "Yes"),
    claim(7, "Test", "Ben", 655, 15, [procedure(71, "EX002", 310, 168, { Deductible: 50, PatientPortion: 42 })], "Yes"),
    claim(9, "Model", "Carla", 440, 15, [procedure(91, "EX004", 60, 48), procedure(92, "EX005", 35, 28)], "No"),
    claim(
      12,
      "Specimen",
      "Finn",
      702,
      14,
      [procedure(121, "EX002", 640, 310, { Deductible: 50, PatientPortion: 180 })],
      "No",
    ),
    claim(15, "Example", "Eva", 821, 14, [procedure(151, "EX001", 180, 140)], "No"),
    claim(18, "Pattern", "Dan", 105, 13, [procedure(181, "EX001", 260, 168.4, { PatientPortion: 41.6 })], "None"),
    claim(20, "Demo", "Leo", 913, 13, [procedure(201, "EX004", 95, 76)], "No"),
  ];
  let note = "";
  let version = 1;
  const isDone = () => claims.every(({ IsEntered, MatchKind }) => IsEntered || MatchKind === "Detached");
  const change = (at, more) => {
    version += 1;
    claims = claims.map((one) => (one.ClpSegmentIndex === at ? { ...one, ...more } : one));
    eras = eras.map((one) => (one.EtransNum === 700 ? { ...one, Status: isDone() ? "NotFinalized" : "Partial" } : one));
  };
  const find = (at) => {
    const one = claims.find(({ ClpSegmentIndex }) => ClpSegmentIndex === at);
    if (!one) throw new Refusal(404, "not_found", "No such claim");
    return one;
  };
  const edit = (EtransNum) => {
    const summary = eras.find((one) => one.EtransNum === EtransNum);
    if (!summary) throw new Refusal(404, "not_found", "No such ERA");
    // Of Gina's and Eva's claims somebody typed a part from the payer's paper. Gina's counts as entered.
    const onClaim = ({ Claim, IsEntered, Paid }) =>
      Claim?.ClaimNum === 48803 ? 100 : IsEntered ? Paid : Claim?.ClaimNum === 48815 ? 90 : 0;
    const sums = (one) => ({ InsPayEst: one.Paid, InsPayAmt: onClaim(one), WriteOffEst: 0, WriteOff: 0 });
    const all = EtransNum === 700 ? claims.map((one) => ({ ...one, Sums: one.Claim ? sums(one) : null })) : [];
    const ClaimsPaidSum = sum(all, "Paid");
    return {
      Etrans: { EtransNum, Note: note, EtransMessageTextNum: 9, ETag: `"${version}"` },
      Summary: summary,
      Choices: [],
      ChoicesReason: null,
      ChoicesWords: null,
      Message: {
        TransactionSet: "0001",
        Handling: { Code: "I", Descript: "Payment with remittance" },
        Amount: summary.InsPaid,
        IsCredit: true,
        Method: { Code: "CHK", Descript: "Check" },
        AccountDigits: "",
        DateEffective: before(today, 1),
        TraceNumber: summary.TransRefNum,
        Payer: {
          Name: summary.PayerName,
          Number: "SAMPLE1",
          Address: "5 Example Street",
          City: "Sampletown",
          State: "OR",
          Zip: "97000",
          Contacts: [{ Kind: "Business", Text: "555-0100" }],
        },
        Payee: { Name: "Example Dental Practice", NumberKind: "NPI", Number: "1000000004" },
        Claims: all,
        ProviderAdjustments: [
          {
            UnknownAmounts: [],
            Npi: "1000000004",
            DateFiscalPeriod: `${today.slice(0, 4)}-12-31`,
            Reason: { Code: "WO", Descript: "Overpayment of an earlier claim taken back" },
            Reference: "48655",
            Amount: cents(ClaimsPaidSum - summary.InsPaid),
          },
        ],
        ClaimsPaidSum,
        ProviderAdjustmentsSum: cents(ClaimsPaidSum - summary.InsPaid),
        Difference: 0,
        NotRead: [],
        Unreadable: [],
        UnknownAmounts: [],
      },
      DeleteRefusal: all.some(({ IsEntered }) => IsEntered) ? "ReceivedClaims" : null,
      AutoProcessRefusal: summary.Status.startsWith("Finalized") ? "Status" : null,
      BatchRefusal: isDone() ? null : "ClaimsNotReceived",
      People: [],
      Covers: { PatNums: all.flatMap(({ Claim }) => (Claim ? [Claim.PatNum] : [])) },
    };
  };
  const preview = (one) => ({
    UnknownAmounts: [],
    IsSupplemental: false,
    InsPayPlanNum: null,
    Patient: {
      PatNum: one.Claim.PatNum,
      LName: one.Patient.LName,
      FName: one.Patient.FName,
      MiddleI: "",
      Preferred: "",
    },
    DateService: one.DateServiceFrom,
    CarrierName: "Sample Insurance",
    Ordinal: 1,
    HasAllowedFeeSched: false,
    CanLeaveOutWriteOffs: true,
    IncludeWriteOffs: true,
    WithoutRow: [],
    WithoutRowPaid: 0,
    Unreadable: [],
    Rows: one.Procedures.map((line) => ({
      UnknownAmounts: [],
      RowKey: "",
      ClaimProcNum: line.SegmentIndex + 5000,
      ProcNum: line.ProcNum,
      Status: "Received",
      CodeSent: line.CodeBilled,
      FeeBilled: line.Fee,
      DedApplied: line.Deductible,
      AllowedOverride: line.Allowed,
      InsPayAmt: line.Paid,
      InsPayEst: line.Paid,
      WriteOff: line.Writeoff,
      Remarks: "",
      ClaimAdjReasonCodes: "",
      IsNew: true,
      ETag: '"1"',
      ClaimNum: one.Claim.ClaimNum,
      Date: one.DateServiceFrom,
      ProvNum: 23,
      CodeNum: 9000 + Number(line.CodeBilled.slice(2)),
      ToothNum: "",
      Surf: "",
      ToothRange: "",
      ClaimPaymentTracking: 0,
      ClaimPaymentNum: 0,
      EraProcedures: [{ ClpSegmentIndex: one.ClpSegmentIndex, SegmentIndex: line.SegmentIndex }],
      Stored: { DedApplied: 0, AllowedOverride: null, InsPayAmt: 0, InsPayEst: line.Paid, WriteOff: 0 },
      ProcFee: line.Fee,
      ProcFeeTotal: line.Fee,
      MayEditWriteOff: true,
    })),
  });
  const has = (text = "", part) => !part || text.toLowerCase().includes(part.toLowerCase());
  return Object.entries({
    "GET /etrans835s/List": ({ query }) => {
      const get = (name) => query.get(name) ?? "";
      const wanted = query.getAll("Status").flatMap((one) => one.split(","));
      const Items = eras.filter((one) => {
        const day = one.DateTimeTrans.slice(0, 10);
        return (
          day >= get("DateFrom") &&
          day <= get("DateTo") &&
          (wanted.length === 0 || wanted.some((status) => one.Status.startsWith(status))) &&
          has(one.PayerName, get("CarrierName")) &&
          has(one.TransRefNum, get("TransRefNum")) &&
          has(one.ControlId, get("ControlId"))
        );
      });
      return { Items, ItemsNext: null };
    },
    "GET /etranss/{}/Era": ({ nums }) => edit(nums[0]),
    "GET /etransmessagetexts/{}": () => ({
      EtransMessageTextNum: 9,
      MessageText: "ST*835*0001~\nBPR*I*1205.4*C*CHK~\nTRN*1*88120455~",
    }),
    "GET /etranss/{}/ClaimChoices": ({ query }) => {
      const one = find(Number(query.get("ClpSegmentIndex")));
      const choice = (ClaimNum, back, ClaimFee, isLikely) => ({
        ...matched(ClaimNum, 105, before(today, back), ClaimFee, "S"),
        Ordinal: 1,
        IsSameFee: isLikely,
        IsSameDate: isLikely,
        IsSamePlan: null,
        IsLikely: isLikely,
        Procedures: one.Procedures.map((line) => ({
          ClaimProcNum: line.SegmentIndex + 5000,
          ProcNum: line.ProcNum,
          Status: "NotReceived",
          CodeSent: line.CodeBilled,
          FeeBilled: ClaimFee,
          SegmentIndex: isLikely ? line.SegmentIndex : null,
        })),
      });
      return {
        PatNum: 105,
        People: [{ PatNum: 105, LName: "Pattern", FName: "Dan", MiddleI: "", Preferred: "" }],
        Claims: [choice(48818, 13, 260, true), choice(48711, 60, 180, false)],
      };
    },
    "POST /etranss/{}/Note": ({ nums, body }) => {
      if (!eras.some(({ EtransNum }) => EtransNum === nums[0])) return notOurs;
      version += 1;
      note = body.Note ?? note;
      return { EtransNum: nums[0], Note: note };
    },
    "POST /etranss/{}/AttachClaim": ({ body }) => {
      const one = find(body.ClpSegmentIndex);
      change(body.ClpSegmentIndex, {
        MatchKind: "Attached",
        Claim: one.Claim ?? matched(body.ClaimNum, 105, one.DateServiceFrom, one.Fee, "S"),
        DoNamesDiffer: false,
      });
    },
    "POST /etranss/{}/DetachClaim": ({ body }) =>
      change(body.ClpSegmentIndex, { MatchKind: "Detached", Claim: null, DoNamesDiffer: null }),
    "POST /etranss/{}/PreviewClaim": ({ body }) => preview(find(body.ClpSegmentIndex)),
    "POST /etranss/{}/ReceiveClaim": ({ body }) => {
      withoutStatus(body);
      const { Claim } = find(body.ClpSegmentIndex);
      change(body.ClpSegmentIndex, { MatchKind: "Attached", IsEntered: true, Claim: { ...Claim, ClaimStatus: "R" } });
    },
    "POST /etranss/{}/SplitClaim": ({ body }) => {
      withoutStatus(body);
      return { Claim: {}, NewClaim: { ClaimNum: 48999 } };
    },
    "POST /etranss/{}/AutoProcess": ({ nums }) => {
      if (nums[0] === 700) {
        const left = claims.filter(({ IsEntered }) => !IsEntered).map(({ ClpSegmentIndex }) => ClpSegmentIndex);
        for (const at of left) {
          const one = find(at);
          if (one.Claim)
            change(at, { MatchKind: "Attached", IsEntered: true, Claim: { ...one.Claim, ClaimStatus: "R" } });
        }
        return {
          Status: "Partial",
          Posted: left.slice(1),
          Left: [{ ClpSegmentIndex: 180, ClaimNum: null, Reason: "No claim was found." }],
        };
      }
      eras = eras.map((one) => (one.EtransNum === nums[0] ? { ...one, Status: "Finalized" } : one));
      return { Status: "Finalized", ClaimPaymentNum: 77, Posted: [1, 2], Left: [] };
    },
    "POST /etranss/{}/Finalize": ({ nums }) => ({ ClaimPaymentNum: onPayment(edit(nums[0])) }),
    "POST /etranss/{}/DeleteEra": ({ nums }) => {
      eras = eras.filter(({ EtransNum }) => EtransNum !== nums[0]);
    },
  });
}
