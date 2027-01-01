// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for claims: those of the made-up accounts can be opened, changed, received and taken back, and new ones made. All of it is
// invented and lasts as long as this runs. Nothing is sent to anybody: "sent" is a word in this file.
import { pass } from "../../../../dev/world.mjs";

const cents = (amount) => Math.round(amount * 100) / 100;
const sum = (amounts) => cents(amounts.reduce((all, one) => all + (one ?? 0), 0));
const today = () => new Date().toISOString().slice(0, 10);

/** `entries`: those of the accounts, which change with the claims. `plansOf` has the insurance of a patient, in order. */
export function claimAnswers({ entries, plansOf, codes, refuse }) {
  let last = 9000;
  const next = () => ++last;
  const payments = new Map();
  const claims = new Map();
  const trackings = [];
  const find = (ProcNum) => entries.find(({ Procedure }) => Procedure?.ProcNum === ProcNum);
  const touch = (claim) => {
    claim.version = next();
    const { Claim, rows } = claim;
    Claim.InsPayAmt = sum(rows.map((one) => one.InsPayAmt));
    Claim.InsPayEst = sum(rows.map((one) => one.InsPayEst));
    Claim.WriteOff = sum(rows.map((one) => one.WriteOff));
    const entry = entries.find((one) => one.Claim?.ClaimNum === Claim.ClaimNum);
    if (entry)
      for (const name of ["ClaimStatus", "InsPayAmt", "InsPayEst", "WriteOff", "DateReceived"])
        entry.Claim[name] = Claim[name];
    return answerOf(claim);
  };
  const answerOf = ({ Claim, version }) => ({ ...Claim, ETag: `"${version}"` });

  /** 80 percent is expected, or what the account says. */
  function add(Claim, ProcNums, { ClaimStatus, InsPayEst, InsPayAmt = 0 }) {
    const { PatNum, ClaimNum } = Claim;
    const procedures = ProcNums.map(find).filter(Boolean);
    const fee = sum(procedures.map(({ Charge }) => Charge)) || 1;
    const part = (amount, { Charge }) => cents((amount * Charge) / fee);
    const plan = plansOf(PatNum)[Claim.ClaimType === "S" ? 1 : 0];
    claims.set(ClaimNum, {
      Claim: {
        ...Claim,
        ClaimStatus,
        PlanNum: plan?.InsPlan.PlanNum ?? null,
        InsSubNum: plan?.InsSub.InsSubNum ?? null,
        ClaimFee: fee,
        CorrectionType: "Original",
        PatRelat: "Self",
        ClaimNote: "",
        ClaimForm: 1,
        ProvBill: 91,
        ProvTreat: 91,
      },
      version: next(),
      rows: procedures.map((one, at) => ({
        ClaimProcNum: next(),
        ProcNum: one.Procedure.ProcNum,
        ClaimNum,
        PatNum,
        ProvNum: one.ProvNum,
        PlanNum: plan?.InsPlan.PlanNum ?? null,
        InsSubNum: plan?.InsSub.InsSubNum ?? null,
        CodeSent: codes.find(({ CodeNum }) => CodeNum === one.Procedure.CodeNum)?.ProcCode ?? "",
        LineNumber: at + 1,
        Status: ClaimStatus === "R" ? "Received" : "NotReceived",
        FeeBilled: one.Charge,
        InsPayEst: part(InsPayEst ?? cents(fee * 0.8), one),
        InsPayAmt: part(InsPayAmt, one),
        WriteOff: 0,
        DedApplied: 0,
        AllowedOverride: -1,
        ProcDate: one.Date,
        DateCP: one.Date,
        ClaimPaymentNum: null,
        SecDateTEdit: new Date().toISOString(),
      })),
    });
  }
  for (const { Claim, PatNum, ProcNums, Date: on } of entries.filter((one) => one.Claim)) {
    const { ClaimNum, ClaimType, ClaimStatus, DateReceived = null } = Claim;
    const isOut = ClaimStatus === "S" || ClaimStatus === "R";
    const sent = isOut ? { DateSent: on, DateSentOrig: on } : { DateSent: null, DateSentOrig: null };
    add({ ClaimNum, PatNum, ClaimType, DateService: on, SecDateEntry: on, DateReceived, ...sent }, ProcNums, Claim);
  }

  // One of them was paid as a total beside its procedures.
  const [oneRow] = claims.get(2101)?.rows ?? [];
  if (oneRow) {
    const ofTotal = { ProcNum: null, CodeSent: "", LineNumber: 0, FeeBilled: 0, InsPayEst: 0, InsPayAmt: 12.5 };
    claims.get(2101).rows.push({ ...oneRow, ...ofTotal, ClaimProcNum: next(), Remarks: "Made up" });
  }

  // And one waits until its crown is seated.
  const crown = claims.get(2104)?.Claim;
  if (crown)
    crown.SeatHold = {
      HoldNum: 1,
      State: "Waiting",
      Group: "Crowns",
      PrepDate: crown.DateService,
      ProcNums: [2004],
      SeatCodes: ["EX005", "EX006"],
      SeatBooked: null,
      DateTimeCreated: `${crown.DateService}T09:00:00-08:00`,
    };

  const get = (number) => {
    const claim = claims.get(Number(number));
    if (!claim) throw refuse(404, "not_found", "There is no such claim");
    return claim;
  };
  const rowOf = (number) => {
    const row = [...claims.values()].flatMap(({ rows }) => rows).find((one) => one.ClaimProcNum === Number(number));
    if (!row) throw refuse(404, "not_found", "There is no such claim procedure");
    return row;
  };
  const drop = (number) => {
    claims.delete(get(number).Claim.ClaimNum);
    const at = entries.findIndex((one) => one.Claim?.ClaimNum === Number(number));
    if (at >= 0) entries.splice(at, 1);
  };

  function edit(number) {
    const { Claim, rows, version } = get(number);
    const plans = plansOf(Claim.PatNum);
    const total = (name) => sum(rows.map((one) => one[name]));
    const fee = sum(rows.filter((one) => one.Status !== "Supplemental").map((one) => one.FeeBilled));
    return {
      ClaimNum: Claim.ClaimNum,
      PatNum: Claim.PatNum,
      Claim: answerOf({ Claim, version }),
      PreparedClaimIdentifier: `${Claim.PatNum}/${Claim.ClaimNum}`,
      IsPreparedClaimIdentifierWithheld: false,
      IsPlanGone: false,
      ConditionCodes: null,
      ValueCodes: [],
      Attachments: get(number).Attachments ?? [],
      People: [],
      PatPlans: plans.map((one) => one.PatPlan),
      InvalidPatPlans: [],
      InsSubs: plans.map((one) => one.InsSub),
      InsPlans: plans.map((one) => one.InsPlan),
      ClaimProcs: rows,
      OtherClaimProcs: [],
      Procedures: [...new Set(rows.map((one) => one.ProcNum))].flatMap((ProcNum) => {
        const one = find(ProcNum);
        if (!one) return [];
        const { Breakdown: _, ...procedure } = one.Procedure;
        return [{ ...procedure, PatNum: one.PatNum, ProcDate: one.Date, ProcFee: one.Charge, UnitQty: 1 }];
      }),
      Totals: {
        FeeBilled: total("FeeBilled"),
        DedApplied: total("DedApplied"),
        AllowedOverride: sum(rows.map((one) => Math.max(0, one.AllowedOverride))),
        InsPayEst: total("InsPayEst"),
        InsPayAmt: total("InsPayAmt"),
        WriteOff: total("WriteOff"),
        PatPortion: cents(fee - total("InsPayAmt") - total("WriteOff")),
      },
      Payments: [...new Set(rows.map((one) => one.ClaimPaymentNum).filter(Boolean))].map((one) => payments.get(one)),
      Trackings: trackings.filter((one) => one.ClaimNum === Claim.ClaimNum),
      Sending: {
        ClearinghouseNum: 1,
        HqClearinghouseNum: 1,
        CommBridge: null,
        Eformat: null,
        IsAttachmentSendAllowed: false,
        NoSendElect: "SendElect",
        Ordinal: Claim.ClaimType === "S" ? 2 : 1,
        CanSendElect: true,
        UnconfirmedSend: null,
      },
      Delivery: null,
      DeliveryState: "NotThroughApi",
      EraEtransNums: [],
      HasPreAuthEob: false,
      MissingTeeth: [],
      ExtractedTeeth: [],
      PaymentEntry: { PayPlans: [], BlueBookClaimProcNums: [] },
      Covers: { PatNums: [Claim.PatNum], PlanNums: [], Modules: ["Account"], SeriesNums: [], From: null, To: null },
    };
  }

  function create({ PatNum, ProcNums, ClaimType, Step, Answers = {} }) {
    const plans = plansOf(PatNum);
    if (plans.length === 0)
      throw refuse(422, "claim_not_made", "No claim was made", { detail: "Patient does not have insurance." });
    const isFree = ProcNums.some((one) => !find(one)?.Charge);
    if (isFree && Answers.zero_fee_procedures === undefined)
      throw refuse(409, "question", "One question", {
        question: {
          code: "zero_fee_procedures",
          text: "You are about to attach a procedure with no fee to this claim. Continue?",
          choices: ["Yes", "No"].map((value) => ({ value, label: value })),
        },
      });
    if (isFree && Answers.zero_fee_procedures === "No") throw refuse(409, "cancelled", "Nothing was made");
    const made = (Step === "Others" ? ["S"] : [ClaimType]).map((type) => {
      const ClaimNum = next();
      const ClaimStatus = Step === "Others" ? "H" : "W";
      const on = today();
      const isWaiting = { DateSent: on, DateSentOrig: null, DateReceived: null };
      entries.push({
        Type: "Claim",
        PatNum,
        Date: on,
        ProvNum: 91,
        ProcNums,
        Claim: { ClaimNum, ClaimType: type, ClaimStatus, CarrierNum: plans[type === "S" ? 1 : 0]?.Carrier.CarrierNum },
      });
      add({ ClaimNum, PatNum, ClaimType: type, DateService: on, SecDateEntry: on, ...isWaiting }, ProcNums, {
        ClaimStatus,
      });
      return touch(claims.get(ClaimNum));
    });
    return { Claims: made, Messages: [] };
  }

  /** Rows by their number; a new one follows the row that it names, or stands for the whole claim. */
  function receive(number, { Mode, Procedures = [], DateCP }) {
    const claim = get(number);
    if (claim.Claim.ClaimStatus === "I") throw refuse(422, "claim_hold_in_process", "It is held");
    for (const { RowKey: _, NewRow, FromClaimProcNum, SecDateTEdit: __, ...typed } of Procedures) {
      const on = DateCP ?? today();
      if (!NewRow) {
        const row = claim.rows.find((one) => one.ClaimProcNum === typed.ClaimProcNum);
        // Of a total that is spread, only what is said to be received is.
        const Status = Mode === "ByProcedure" ? "Received" : row?.Status;
        if (row) Object.assign(row, { Status, DateCP: on }, typed);
        continue;
      }
      const { ClaimProcNum: ___, ...from } = claim.rows.find((one) => one.ClaimProcNum === FromClaimProcNum) ?? {};
      const empty = { ProcNum: null, ClaimNum: claim.Claim.ClaimNum, PatNum: claim.Claim.PatNum, ProvNum: 91 };
      const Status = NewRow === "Supplemental" ? "Supplemental" : "Received";
      const amounts = { ...typed, ClaimProcNum: next(), Status, DateCP: on, FeeBilled: 0, InsPayEst: 0 };
      claim.rows.push({ ...empty, ...from, ClaimPaymentNum: null, ...amounts });
    }
    if (Mode === "ByTotal" && Procedures.some(({ NewRow }) => NewRow === "Total"))
      for (const row of claim.rows) if (row.Status === "NotReceived") row.Status = "Received";
    Object.assign(claim.Claim, { ClaimStatus: "R", DateReceived: claim.Claim.DateReceived ?? today() });
    return touch(claim);
  }

  function save(number, { Claim = {}, ClaimProcs = [], CorrectionType, OrigRefNum, ClaimIdentifier }) {
    const claim = get(number);
    const beside = { CorrectionType, OrigRefNum, ClaimIdentifier };
    Object.assign(claim.Claim, Claim);
    for (const [name, value] of Object.entries(beside)) if (value !== undefined) claim.Claim[name] = value;
    for (const { SecDateTEdit: _, ...change } of ClaimProcs)
      Object.assign(claim.rows.find((one) => one.ClaimProcNum === change.ClaimProcNum) ?? {}, change);
    return touch(claim);
  }

  const markSent = (claim, more = {}) => {
    const DateSentOrig = claim.Claim.DateSentOrig ?? today();
    Object.assign(claim.Claim, { ClaimStatus: "S", DateSent: today(), DateSentOrig, ...more });
    return touch(claim);
  };

  function batch({ FinalizeClaimNum }) {
    const { Claim, rows } = get(FinalizeClaimNum);
    const waiting = rows.filter((one) => one.InsPayAmt && !one.ClaimPaymentNum);
    if (waiting.length === 0)
      throw refuse(422, "nothing_to_pay", "There are no valid received payments for this claim.");
    const ClaimPaymentNum = next();
    const InsPayAmt = sum(waiting.map((one) => one.InsPayAmt));
    for (const one of waiting) one.ClaimPaymentNum = ClaimPaymentNum;
    const CarrierName = plansOf(Claim.PatNum)[0]?.Carrier.CarrierName ?? "";
    const check = { CheckDate: today(), DateIssued: null, CheckAmt: InsPayAmt, CheckNum: "", BankBranch: "", Note: "" };
    payments.set(ClaimPaymentNum, {
      ClaimPaymentNum,
      ...check,
      CarrierName,
      InsPayAmt,
      PayType: null,
      IsPartial: true,
    });
    return { ...payments.get(ClaimPaymentNum), ETag: `"${next()}"` };
  }

  function split(number, { ProcNums }) {
    const old = get(number);
    const moved = old.rows.filter((one) => ProcNums.includes(one.ProcNum));
    old.rows = old.rows.filter((one) => !moved.includes(one));
    const ClaimNum = next();
    claims.set(ClaimNum, { Claim: { ...old.Claim, ClaimNum }, version: next(), rows: moved });
    for (const one of moved) one.ClaimNum = ClaimNum;
    const entry = entries.find((one) => one.Claim?.ClaimNum === Number(number));
    if (entry) {
      entry.ProcNums = entry.ProcNums.filter((one) => !ProcNums.includes(one));
      entries.push({ ...entry, ProcNums, Claim: { ...entry.Claim, ClaimNum } });
    }
    return { Claim: touch(old), NewClaim: touch(claims.get(ClaimNum)) };
  }

  const toChoose = (number) => ({
    PatNum: Number(number),
    PatPlans: plansOf(Number(number)).map(({ PatPlan }) => ({ ...PatPlan, Relationship: "Self" })),
    InsSubs: plansOf(Number(number)).map(({ InsSub, Carrier }) => ({
      ...InsSub,
      SubscriberName: { LName: "Sample", FName: "Ana" },
      CarrierName: Carrier.CarrierName,
      DateEffective: null,
      DateTerm: null,
      IsOfPatient: true,
      IsPlanGone: false,
    })),
    Covers: { PatNums: [Number(number)], PlanNums: [], Modules: [], SeriesNums: [], From: null, To: null },
    ServerDateTime: new Date().toISOString(),
  });

  /** On a claim already, or still waited for: every procedure has an estimate for each plan. */
  function estimates(query) {
    const PatNum = Number(query.get("PatNum"));
    const onClaims = [...claims.values()].flatMap(({ rows }) => rows).filter((one) => one.PatNum === PatNum);
    const open = entries
      .filter((one) => one.Procedure && one.PatNum === PatNum)
      .flatMap(({ Procedure: { ProcNum } }) =>
        plansOf(PatNum)
          .map(({ InsSub: { InsSubNum, PlanNum } }) => ({ ProcNum, InsSubNum, PlanNum, PatNum, Status: "Estimate" }))
          .filter(({ InsSubNum }) => !onClaims.some((one) => one.ProcNum === ProcNum && one.InsSubNum === InsSubNum)),
      );
    const wanted = query.get("Statuses")?.split(",");
    const Items = [...onClaims, ...open].filter((one) => !wanted || wanted.includes(one.Status));
    return { Items, Next: null, ServerDateTime: new Date().toISOString() };
  }

  function track({ ClaimNums, TrackingDefNum = null, TrackingErrorDefNum = null, Note = "" }) {
    if (!ClaimNums.every((one) => claims.has(one))) return pass;
    for (const ClaimNum of ClaimNums) {
      const row = { ClaimTrackingNum: next(), ClaimNum, TrackingType: "StatusHistory", UserNum: 1 };
      trackings.push({ ...row, DateTimeEntry: new Date().toISOString(), TrackingDefNum, TrackingErrorDefNum, Note });
      touch(claims.get(ClaimNum));
    }
    return undefined;
  }
  /** "Sent" is a word here: nothing goes to anybody. */
  function send({ ClaimNums }) {
    if (!ClaimNums.every((one) => claims.has(one))) return pass;
    for (const one of ClaimNums) markSent(claims.get(one));
    return { Batches: [], Claims: [] };
  }
  const payment = (number) => payments.get(Number(number)) ?? {};
  return [
    [/^GET \/api\/v1\/claims\/(\d+)\/Edit$/, (_, _query, number) => edit(number)],
    [/^GET \/api\/v1\/claimprocs\/(\d+)$/, (_, _query, number) => rowOf(number)],
    [
      /^PUT \/api\/v1\/claimprocs\/(\d+)$/,
      (_, body, number) => {
        const row = Object.assign(rowOf(number), body, body.Status === "Received" && { DateCP: today() });
        touch(get(row.ClaimNum));
        return row;
      },
    ],
    [
      /^POST \/api\/v1\/claimprocs\/(\d+)\/Save$/,
      (_, { Answers: __, ...body }, number) => {
        const row = Object.assign(rowOf(number), body);
        touch(get(row.ClaimNum));
        return row;
      },
    ],
    [
      /^DELETE \/api\/v1\/claimprocs\/(\d+)$/,
      (_, _query, number) => {
        const claim = get(rowOf(number).ClaimNum);
        claim.rows = claim.rows.filter((one) => one.ClaimProcNum !== Number(number));
        touch(claim);
      },
    ],
    [/^GET \/api\/v1\/claimprocs$/, (_, query) => estimates(query)],
    [
      /^GET \/api\/v1\/patients\/(\d+)\/InsPlansToChoose$/,
      (_, query, number) => (query.get("ForForm") ? pass : toChoose(number)),
    ],
    [/^POST \/api\/v1\/claims\/FromProcedures$/, (_, body) => create(body)],
    [/^POST \/api\/v1\/claims\/CustomTracking$/, (_, body) => track(body)],
    [/^POST \/api\/v1\/claims\/Send$/, (_, body) => send(body)],
    [/^POST \/api\/v1\/claims\/(\d+)\/Delete$/, (_, _query, number) => drop(number)],
    // Nobody else ever has one open here.
    [
      /^POST \/api\/v1\/claims\/(\d+)\/(?:Take|Keep|GiveBack)EditLock$/,
      (_, _body, number) => ({ ClaimNum: Number(number), Holder: null, KeepSeconds: 60, FreeMinutes: 5, IsMine: true }),
    ],
    [/^POST \/api\/v1\/claims\/Printed$/, () => undefined],
    [/^POST \/api\/v1\/claims\/(\d+)\/CancelNew$/, (_, _query, number) => drop(number)],
    [
      /^POST \/api\/v1\/claims\/(\d+)\/Save$/,
      (_, body, number) => {
        if (body.Attachments)
          get(number).Attachments = body.Attachments.map((one) => ({
            ...one,
            ClaimAttachNum: next(),
            ClaimNum: Number(number),
          }));
        return save(number, body);
      },
    ],
    // The bytes are kept nowhere, so an attachment that is stored can't be shown again here.
    [/^POST \/api\/v1\/claimattaches\/Files$/, () => ({ ActualFileName: `made-up-${next()}` })],
    [/^POST \/api\/v1\/claims\/(\d+)\/ReceivePayment$/, (_, body, number) => receive(number, body)],
    [/^POST \/api\/v1\/claims\/(\d+)\/Split$/, (_, body, number) => split(number, body)],
    [
      /^POST \/api\/v1\/claims\/(\d+)\/Resend$/,
      (_, { AsReplacement }, number) => markSent(get(number), AsReplacement ? { CorrectionType: "Replacement" } : {}),
    ],
    [/^POST \/api\/v1\/claimpayments\/Batch$/, (_, body) => batch(body)],
    [
      /^PUT \/api\/v1\/claimpayments\/(\d+)$/,
      (_, body, number) => ({ ...Object.assign(payment(number), body), ETag: `"${next()}"` }),
    ],
    [/^POST \/api\/v1\/claimpayments\/(\d+)\/FinalizeDates$/, () => undefined],
    [
      /^DELETE \/api\/v1\/claimpayments\/(\d+)$/,
      (_, _query, number) => {
        for (const { rows } of claims.values())
          for (const one of rows) if (one.ClaimPaymentNum === Number(number)) one.ClaimPaymentNum = null;
        payments.delete(Number(number));
      },
    ],
  ];
}
