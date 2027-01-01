// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up laboratories and lab cases: some on their way, one that should be here and isn't, one of no visit. What is saved stays until the
// server ends.

const at = (day, minutes) =>
  `${day}T${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00-08:00`;
const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

const laboratory = (LaboratoryNum, Description, Phone, Notes = "", IsHidden = false) => ({
  LaboratoryNum,
  Description,
  Phone,
  Notes,
  IsHidden,
  Slip: null,
  Address: `${LaboratoryNum} Invented Road`,
  City: "Sampletown",
  State: "OR",
  Zip: "97000",
  Email: `lab${LaboratoryNum}@example.com`,
  WirelessPhone: "",
});

/** What the practice's lists have for it. */
export const lists = {
  SheetDefs: [{ SheetDefNum: 9101, SheetType: "LabSlip", Description: "Made-up lab slip" }],
};

/** `refuse(status, code, title)` makes a refusal, `change` tells an event, `screen(request, name, read)` is what comes back beside a save. */
export function makeLab({ today, patients, refuse, change, screen }) {
  let number = 100;
  let version = 0;
  const laboratories = [
    laboratory(1, "Example Lab", "(503)555-0181", "Made-up note: picks up at noon"),
    laboratory(2, "Sample Ceramics", "(503)555-0184"),
    laboratory(3, "Old Trial Lab", "(503)555-0189", "", true),
  ].map((one) => ({ ...one, etag: '"l1"' }));
  let turnarounds = [
    [1, 1, "Sample crown", 5, 7],
    [2, 1, "Made-up night guard", 0, 3],
    [3, 2, "Sample bridge", 8, 10],
  ].map(([LabTurnaroundNum, LaboratoryNum, Description, DaysPublished, DaysActual]) => ({
    LabTurnaroundNum,
    LaboratoryNum,
    Description,
    DaysPublished,
    DaysActual,
  }));
  const visit = (AptNum, PatNum, AptStatus, days, minutes, ProcDescript) => ({
    AptNum,
    PatNum,
    AptStatus,
    AptDateTime: days === null ? null : at(plus(today, days), minutes),
    ProcDescript,
  });
  const visits = [
    visit(7001, 912, "Scheduled", 0, 540, "14 build-up, 14 crown"),
    visit(7002, 912, "Planned", null, 0, "14 build-up, 14 crown"),
    visit(7003, 871, "Scheduled", 2, 600, "30 crown"),
    visit(7004, 440, "Scheduled", 9, 840, "Made-up night guard"),
    visit(7005, 655, "UnschedList", -20, 540, "19 sample crown"),
    visit(7006, 533, "Complete", -9, 540, "3 sample crown"),
    visit(7007, 871, "Planned", null, 0, "18 sample crown"),
  ];
  const one = (LabCaseNum, PatNum, LaboratoryNum, days, more = {}) => {
    const [created, sent, received, checked] = days;
    const time = (day, minutes) => (day === undefined || day === null ? null : at(plus(today, day), minutes));
    return {
      LabCaseNum,
      PatNum,
      LaboratoryNum,
      ProvNum: 1,
      AptNum: null,
      PlannedAptNum: null,
      DateTimeCreated: time(created, 970),
      DateTimeSent: time(sent, 545),
      DateTimeRecd: time(received, 620),
      DateTimeChecked: time(checked, 700),
      DateTimeDue: null,
      Instructions: "",
      LabFee: 0,
      InvoiceNum: "",
      Products: [],
      slip: null,
      etag: '"c1"',
      ...more,
    };
  };
  const product = (Material, Shade, ToothRange, Notes) => ({
    LabCaseProductNum: ++number,
    Material,
    Shade,
    ToothRange,
    Notes,
  });
  let cases = [
    one(1, 912, 1, [-17, -13, -1], {
      AptNum: 7001,
      PlannedAptNum: 7002,
      DateTimeDue: at(plus(today, -1), 720),
      LabFee: 185,
      Instructions:
        "Made-up instructions: crown on 14, a little lighter than 13. Call before you start if the edge isn't clear.",
      Products: [product("Sample ceramic", "A2", "14", "Polish well")],
      sent: true,
    }),
    one(2, 871, 1, [-17, -16], {
      AptNum: 7003,
      DateTimeDue: at(today, 1020),
      Instructions: "Crown 30. Shade A3, full contour.",
      LabFee: 185,
    }),
    one(3, 440, 2, [-3], {
      AptNum: 7004,
      DateTimeDue: at(plus(today, 7), 1020),
      Instructions: "Night guard, upper, hard.",
    }),
    one(4, 655, 1, [-30, -28, -20, -19], { AptNum: 7005, slip: 9201 }),
    one(5, 533, 2, [-25, -24, -14, -13], { AptNum: 7006, InvoiceNum: "MU-4410" }),
    one(6, 871, 2, [-59, -58, -41], { Instructions: "Night guard, upper, hard." }),
  ];
  const name = (PatNum) => patients.find((each) => each.PatNum === PatNum) ?? null;
  const visitOf = (AptNum) => visits.find((each) => each.AptNum === AptNum) ?? null;
  const plain = ({ slip: _, sent: __, etag: ___, ...rest }) => rest;
  const find = (num) => cases.find((each) => each.LabCaseNum === num) ?? gone();
  const gone = () => {
    throw refuse(404, "not_found", "No such lab case");
  };
  const checked = (etag, request) => {
    if (request.headers["if-match"] !== etag) throw refuse(412, "precondition_failed", "Changed by somebody else");
  };
  const window = (num) => {
    const found = find(num);
    const patient = name(found.PatNum);
    const shown = (each) =>
      each && {
        AptNum: each.AptNum,
        AptStatus: each.AptStatus,
        AptDateTime: each.AptDateTime,
        ProcDescript: each.ProcDescript,
      };
    const account = { GlidewellAcctNum: 1, AccountNumber: "1001", ProvNums: [1] };
    const Sent = {
      GlidewellAcctNum: 1,
      Scanner: "ITero",
      OrderStatus: "Shipped",
      VendorRxId: "MU-77",
      IsAnswerReadable: true,
      VendorOrderId: "",
      OutboundCarrier: "Made-up Post",
      OutboundTrackingNumber: "0000-1111",
      Products: "Sample ceramic",
      Shade: "A2",
      ToothRange: "14",
      Notes: "",
    };
    return {
      LabCase: { ...plain(found), ETag: found.etag },
      Patient: patient && {
        PatNum: patient.PatNum,
        LName: patient.LName,
        FName: patient.FName,
        MiddleI: patient.MiddleI ?? "",
        Preferred: patient.Preferred ?? "",
      },
      Appointment: shown(visitOf(found.AptNum)),
      PlannedAppointment: shown(visitOf(found.PlannedAptNum)),
      LabSlipSheetNum: found.slip,
      // Only the patient whom most pages show is with a laboratory that takes orders online.
      Glidewell: found.PatNum === 912 ? { Accounts: [account], Sent: found.sent ? Sent : null } : null,
      Covers: { PatNums: [found.PatNum] },
    };
  };
  const event = (what, { LabCaseNum: Key, PatNum }) =>
    change({ Type: `labcase.${what}`, Resource: "labcases", Key, PatNum });
  const row = (each) => {
    const appointment = visitOf(each.AptNum) ?? visitOf(each.PlannedAptNum);
    const patient = name(each.PatNum);
    const lab = laboratories.find((other) => other.LaboratoryNum === each.LaboratoryNum);
    return {
      LabCaseNum: each.LabCaseNum,
      ETag: each.etag,
      PatNum: each.PatNum,
      LName: patient?.LName ?? "",
      FName: patient?.FName ?? "",
      MiddleI: patient?.MiddleI ?? "",
      Preferred: patient?.Preferred ?? "",
      AptNum: appointment?.AptNum ?? null,
      AptStatus: appointment?.AptStatus ?? null,
      AptDateTime: appointment?.AptDateTime ?? null,
      AptClinicNum: null,
      Op: null,
      ProcDescript: appointment?.ProcDescript ?? "",
      LaboratoryNum: each.LaboratoryNum,
      LaboratoryName: lab?.Description ?? "",
      LaboratoryPhone: lab?.Phone ?? "",
      DateTimeSent: each.DateTimeSent,
      DateTimeRecd: each.DateTimeRecd,
      DateTimeChecked: each.DateTimeChecked,
      Instructions: each.Instructions,
    };
  };
  const list = (Items, more) => ({ Items, Next: null, ServerDateTime: new Date().toISOString(), ...more });
  const whole = (num) => {
    const found = laboratories.find((each) => each.LaboratoryNum === num) ?? gone();
    const { etag, ...rest } = found;
    return { body: { ...rest, Turnarounds: turnarounds.filter((each) => each.LaboratoryNum === num) }, etag };
  };

  /** The list as the page asks for it: each input by its name. */
  const shownList = (query) => {
    const [from, to] = [query.DateFrom ?? "", query.DateTo ?? "9999"];
    const rows = cases
      .map(row)
      .filter((each) =>
        each.AptNum === null
          ? query.WithUnattached === "true"
          : (query.WithCompleted === "true" || each.AptStatus !== "Complete") &&
            (each.AptDateTime ?? "").slice(0, 10) >= from &&
            (each.AptDateTime ?? "").slice(0, 10) <= to,
      )
      .sort((a, b) => (a.AptDateTime ?? "").localeCompare(b.AptDateTime ?? ""));
    return list(rows, { Count: rows.length, Covers: { PatNums: rows.map((each) => each.PatNum) } });
  };
  /** By name and number; each gives back `{ body, etag }`. */
  return {
    "GET /labcases/ByAppointment": ({ query }) => ({ body: shownList(Object.fromEntries(query)) }),
    "GET /labcases": ({ query }) => {
      const PatNum = Number(query.get("PatNum"));
      const AptNum = Number(query.get("AptNum"));
      // Of a visit that another module has made up that one knows better.
      if (AptNum && !visitOf(AptNum)) return undefined;
      const rows = cases.filter(
        (each) =>
          (!PatNum || each.PatNum === PatNum) &&
          (!AptNum || each.AptNum === AptNum) &&
          (query.get("Open") !== "true" || !each.DateTimeChecked),
      );
      return { body: list(rows.map(({ Products: _, ...each }) => plain(each))) };
    },
    "GET /labcases/{}/Edit": ({ number: num }) => ({ body: window(num) }),
    "POST /labcases/Save": ({ body, request }) => {
      const { LabCaseNum, Products, ...fields } = body;
      const before = LabCaseNum ? find(LabCaseNum) : one(++number, body.PatNum, null, [0]);
      if (LabCaseNum) checked(before.etag, request);
      const stored = {
        ...before,
        ...fields,
        etag: `"c${++version + 1}"`,
        Products: Products.map((each) => ({
          ...before.Products.find((old) => old.LabCaseProductNum === each.LabCaseProductNum),
          ...each,
          LabCaseProductNum: each.LabCaseProductNum ?? ++number,
        })),
      };
      cases = LabCaseNum ? cases.map((each) => (each === before ? stored : each)) : [...cases, stored];
      event(LabCaseNum ? "updated" : "created", stored);
      return {
        body: {
          ...plain(stored),
          ...screen(request, "getLabCaseEdit", () => window(stored.LabCaseNum)),
          ...screen(request, "listLabCasesShown", shownList),
        },
        etag: stored.etag,
      };
    },
    "DELETE /labcases/{}": ({ number: num, request }) => {
      const found = find(num);
      checked(found.etag, request);
      if (found.slip || found.sent)
        throw refuse(409, "in_use", "Cannot delete LabCase because lab slip is still attached.");
      cases = cases.filter((each) => each !== found);
      event("deleted", found);
      return { body: undefined };
    },
    "POST /labcases/Attach": ({ body }) => {
      const { LabCaseNums, ...to } = body;
      for (const num of LabCaseNums) Object.assign(find(num), to, { etag: `"c${++version + 1}"` });
      for (const num of LabCaseNums) event("updated", find(num));
      return { body: undefined };
    },
    "GET /laboratories": () => ({ body: list(laboratories.map(({ etag: _, ...rest }) => rest)) }),
    "GET /laboratories/{}/Whole": ({ number: num }) => whole(num),
    "GET /labturnarounds": ({ query }) => ({
      body: list(turnarounds.filter((each) => each.LaboratoryNum === Number(query.get("LaboratoryNum")))),
    }),
    "GET /labturnarounds/{}/DueDate": ({ number: num, query }) => {
      // Without the weekends, as the API counts.
      let day = query.get("DateSent") ?? today;
      for (let left = turnarounds.find((each) => each.LabTurnaroundNum === num)?.DaysActual ?? 0; left > 0; ) {
        day = plus(day, 1);
        if (![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())) left -= 1;
      }
      return { body: { DateTimeDue: at(day, 1020) } };
    },
    "POST /laboratories/Save": ({ body, request }) => {
      const { Turnarounds, LaboratoryNum, ...fields } = body;
      const before = laboratories.find((each) => each.LaboratoryNum === LaboratoryNum);
      if (before) checked(before.etag, request);
      const num = LaboratoryNum ?? ++number;
      const stored = {
        ...(before ?? laboratory(num, "", "")),
        ...fields,
        LaboratoryNum: num,
        etag: `"l${++version + 1}"`,
      };
      if (before) laboratories[laboratories.indexOf(before)] = stored;
      else laboratories.push(stored);
      turnarounds = [
        ...turnarounds.filter((each) => each.LaboratoryNum !== num),
        ...Turnarounds.map((each) => ({ LabTurnaroundNum: ++number, ...each, LaboratoryNum: num })),
      ];
      change({ Type: "laboratory.updated", Resource: "laboratories", Key: num });
      return { ...whole(num), etag: stored.etag };
    },
    "DELETE /laboratories/{}": ({ number: num, request }) => {
      checked(whole(num).etag, request);
      if (cases.some((each) => each.LaboratoryNum === num))
        throw refuse(409, "in_use", "Lab cases use this laboratory.");
      laboratories.splice(
        laboratories.findIndex((each) => each.LaboratoryNum === num),
        1,
      );
      change({ Type: "laboratory.deleted", Resource: "laboratories", Key: num });
      return { body: undefined };
    },
    "GET /appointments/{}": ({ number: num }) => {
      const found = visitOf(num);
      // The others are the appointment book's.
      return found ? { body: found } : undefined;
    },
    "POST /audit/trail/Printing": () => ({ body: undefined }),
  };
}

/** Finds the route of an address: numbers in it stand as {}. */
export function routeOf(routes, method, path) {
  const number = /\/(\d+)(?=\/|$)/.exec(path)?.[1];
  const route = routes[`${method} ${number ? path.replace(`/${number}`, "/{}") : path}`];
  return route && { route, number: Number(number) };
}
