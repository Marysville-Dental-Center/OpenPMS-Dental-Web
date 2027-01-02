// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up prescriptions, templates and services about them. What is saved stays until the server ends.

const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

const templates = [
  ["Sample capsules 250 mg", "1 capsule 3 times a day until all are taken", "21", "0", "Take with food."],
  ["Sample capsules 500 mg", "1 capsule 4 times a day until all are taken", "28", "0", "Take with food."],
  [
    "Sample tablets 5 mg",
    "1 tablet when in pain, at most 4 a day and never more than 2 at once. Stop after 3 days, and call if it isn't better by then",
    "6",
    "0",
    "Do not drive.",
    true,
    "Made-up note: ask first",
  ],
  ["Sample rinse 0.1%", "Rinse twice a day for a week", "1 bottle", "0", "Do not swallow."],
  ["Sample paste", "Brush each evening", "1 tube", "2", ""],
].map(([Drug, Sig, Disp, Refills, PatientInstruction, IsControlled = false, Notes = ""], index) => ({
  RxDefNum: index + 1,
  Drug,
  Sig,
  Disp,
  Refills,
  PatientInstruction,
  IsControlled,
  IsProcRequired: IsControlled,
  Notes,
  RxCui: 0,
}));

/** What the practice's lists have for it. */
export const lists = {
  Prefs: [
    { PrefName: "RxHasProc", ValueString: "1" },
    { PrefName: "RxHideProvsWithoutDEA", ValueString: "0" },
    { PrefName: "EhrRxAlertHighSeverity", ValueString: "0" },
    { PrefName: "SheetsDefaultRx", ValueString: "0" },
  ],
  Programs: [
    { ProgramNum: 181, ProgName: "eRx", ProgDesc: "Made-up eRx", Enabled: true },
    { ProgramNum: 182, ProgName: "PDMP", ProgDesc: "Made-up PDMP", Enabled: true },
  ],
  Pharmacies: [
    { PharmacyNum: 1, StoreName: "Example Pharmacy", City: "Sampletown" },
    { PharmacyNum: 2, StoreName: "Sample Pharmacy", City: "Sampletown" },
  ],
};

const field = (FieldType, XPos, YPos, Width, Height, FieldValue = "", more = {}) => ({
  FieldType,
  FieldName: "",
  FieldValue,
  XPos,
  YPos,
  Width,
  Height,
  FontSize: 9,
  FontName: "Arial",
  FontIsBold: false,
  GrowthBehavior: "None",
  TextAlign: "Left",
  ItemColor: -16777216,
  ...more,
});

/** As the API fills a layout, in few fields. */
function filled(kind, rows, name) {
  const isOne = kind === "Rx";
  const fields = rows.flatMap((rx, index) => {
    const [x, y] = [index % 2 ? 560 : 20, index > 1 ? 440 : 20];
    return [
      field("OutputText", x, y, 250, 16, name, { FieldName: "pat.nameFL", FontIsBold: true }),
      field("OutputText", x, y + 40, 400, 16, rx.Drug, {
        FieldName: "Drug",
        FontIsBold: true,
        GrowthBehavior: "DownLocal",
      }),
      field("OutputText", x, y + 60, 400, 16, rx.Sig, { FieldName: "Sig", GrowthBehavior: "DownLocal" }),
      field("OutputText", x, y + 80, 400, 16, `Disp: ${rx.Disp}   Refills: ${rx.Refills}`),
      ...(kind === "RxInstruction"
        ? [field("OutputText", x, y + 110, 600, 16, rx.PatientInstruction, { GrowthBehavior: "DownGlobal" })]
        : [
            field("Line", x, y + 200, 250, 0),
            field("StaticText", x, y + 204, 250, 16, "Signature of Prescriber"),
            field("Rectangle", x, y + 240, 12, 12),
          ]),
    ];
  });
  return {
    Sheet: {
      SheetType: kind,
      Width: isOne ? 425 : 850,
      Height: isOne ? 550 : 1100,
      IsLandscape: kind !== "RxInstruction",
      FontSize: 9,
      FontName: "Arial",
    },
    Fields: fields,
    Grids: [],
  };
}

/** What a page says about the patient's allergies isn't stored with the prescription. */
const withoutAsked = ({ Answers: _, AllergiesSeen: __, RxAlertsSeen: ___, ...fields }) => fields;

/** `refuse(status, code, title, more)` makes a refusal, `change` tells an event, `screen(request, name, read)` is what comes back beside a save. */
export function makeRx({ today, patients, refuse, change, screen }) {
  let version = 1;
  let last = 400;
  const one = (RxNum, days, template, more = {}) => {
    const { RxDefNum: _, Notes: __, RxCui: ___, ...rest } = templates[template - 1] ?? {};
    return {
      RxNum,
      PatNum: 912,
      RxDate: plus(today, days),
      Drug: "",
      Sig: "",
      Disp: "",
      Refills: "",
      PatientInstruction: "",
      IsControlled: false,
      IsProcRequired: false,
      ...rest,
      Notes: "",
      ProvNum: 1,
      PharmacyNum: 2,
      ProcNum: 0,
      DaysOfSupply: 0,
      SendStatus: "Printed",
      DosageCode: "",
      ErxPharmacyInfo: "",
      ClinicNum: null,
      UserNum: null,
      RxType: "Rx",
      etag: '"r1"',
      ...more,
    };
  };
  let rows = [
    one(301, -49, 1, { Notes: "Call if it swells" }),
    one(302, -49, 4),
    one(303, -231, 5),
    one(304, -231, 3, { ProcNum: 8801 }),
    one(305, -668, 5, { SendStatus: "SentElect", ErxPharmacyInfo: "Sample Pharmacy, 1 Invented Road, Sampletown" }),
    one(306, -2768, 1, { ProvNum: null }),
    one(307, -231, 0, { RxType: "LogicoyAccess", UserNum: 2, ProvNum: 1 }),
  ];
  const plain = ({ etag: _, ...rx }) => rx;
  const procedure = (ProcNum, ProcStatus, days, CodeNum, ToothNum) => ({
    ProcNum,
    CodeNum,
    ProcStatus,
    DateTP: plus(today, days),
    DateComplete: ProcStatus === "C" ? plus(today, days) : null,
    ToothNum,
    Surf: "",
    IsInProcess: false,
  });
  const find = (number) => {
    const row = rows.find((each) => each.RxNum === number);
    if (!row) throw refuse(404, "not_found", "Not found");
    return row;
  };
  const window = (PatNum, row) => ({
    PatNum,
    RxPat: row ? plain(row) : null,
    RowETag: row?.etag ?? null,
    SheetNum: null,
    PatientClinicNum: null,
    PriProv: patients.find((each) => each.PatNum === PatNum)?.PriProv ?? 1,
    Procedures: [procedure(8801, "C", -231, 3, "14"), procedure(8802, "TP", -20, 2, "30")],
    Covers: { PatNums: [PatNum] },
  });
  const checked = (row, { headers }) => {
    if (headers["if-match"] !== row.etag) throw refuse(412, "precondition_failed", "Changed meanwhile");
  };
  const event = (what, row) =>
    change({ Type: `rxpat.${what}`, Resource: "rxpats", Key: row.RxNum, PatNum: row.PatNum });
  const answer = (row, request) => ({
    body: { ...plain(row), ...screen(request, "getRxPatEdit", () => window(row.PatNum, row)) },
    etag: row.etag,
  });
  const report = (more) => ({
    State: "Report",
    Url: null,
    QueryID: null,
    Scores: [],
    Message: null,
    Details: [],
    Source: null,
    RxNum: null,
    CertificateNotAfter: null,
    ...more,
  });
  const look = (PatNum, RxType) => {
    const row = one(++last, 0, 0, { PatNum, RxType, UserNum: 1, Drug: "", Sig: "" });
    rows = [...rows, row];
    event("created", row);
    return row.RxNum;
  };
  const address = "https://example.com/made-up-service";
  return {
    "GET /rxpats": ({ query }) => ({
      body: {
        Items: rows.filter((each) => each.PatNum === Number(query.get("PatNum"))).map(plain),
        HasMore: false,
        ServerDateTime: `${today}T09:08:00-08:00`,
      },
    }),
    "GET /rxpats/NewEditData": ({ query }) => ({ body: window(Number(query.get("PatNum")), undefined) }),
    "GET /rxpats/{}/EditData": ({ number }) => ({ body: window(find(number).PatNum, find(number)) }),
    "POST /rxpats": ({ body, request }) => {
      const { RxDefNum: _, ...fields } = withoutAsked(body);
      const row = one(++last, 0, 0, { SendStatus: "Unsent", ...fields });
      rows = [...rows, row];
      event("created", row);
      return answer(row, request);
    },
    "PUT /rxpats/{}": ({ number, body, request }) => {
      const before = find(number);
      checked(before, request);
      const row = { ...before, ...withoutAsked(body), etag: `"r${++version}"` };
      rows = rows.map((each) => (each === before ? row : each));
      event("updated", row);
      return answer(row, request);
    },
    "DELETE /rxpats/{}": ({ number, request }) => {
      // What stands only in the Chart's own made-up list isn't here.
      const row = rows.find((each) => each.RxNum === number);
      if (!row) return undefined;
      checked(row, request);
      rows = rows.filter((each) => each !== row);
      event("deleted", row);
      return { body: undefined };
    },
    "POST /rxpats/Print": ({ body }) => {
      if (body.CheckOnly) return { body: { Items: [], Skipped: [] } };
      rows = rows.map((each) =>
        body.RxNums.includes(each.RxNum) && !["InElectQueue", "SentElect"].includes(each.SendStatus)
          ? { ...each, SendStatus: "Printed", etag: `"r${++version}"` }
          : each,
      );
      const Items = rows.filter((each) => body.RxNums.includes(each.RxNum));
      for (const row of Items) event("updated", row);
      return { body: { Items: Items.map(plain), Skipped: [] } };
    },
    "GET /rxdefs": () => ({ body: { Items: templates, HasMore: false, ServerDateTime: `${today}T09:08:00-08:00` } }),
    "GET /rxdefs/{}/AlertMatches": ({ number, query }) => ({
      body: {
        Items:
          number < 3 && query.get("PatNum") === "912"
            ? [
                {
                  RxAlertNum: number,
                  Kind: "Allergy",
                  DefNum: 1,
                  RowNum: 1,
                  Name: "made-up pills",
                  NotificationMsg: "",
                  IsHighSignificance: true,
                },
              ]
            : [],
      },
    }),
    "POST /sheets/Fill": ({ body }) => {
      // Other kinds are other modules'.
      if (!body.RxNums) return undefined;
      const row = patients.find((each) => each.PatNum === body.PatNum);
      const name = [row?.FName, row?.LName].filter(Boolean).join(" ");
      return { body: filled(body.BuiltIn, body.RxNums.map(find), name) };
    },
    "GET /audit/trail/Record": ({ query }) => {
      if (query.get("Kind") !== "Prescription") return undefined;
      const row = find(Number(query.get("Key")));
      const Items = [
        {
          SecurityLogNum: 1,
          LogDateTime: `${row.RxDate}T10:05:00-08:00`,
          PermType: "RxCreate",
          LogText: `CREATED(${row.Drug}, Disp:${row.Disp}, Refills:${row.Refills})`,
          UserNum: 2,
          UserName: "Dr. Example",
          PatNum: row.PatNum,
          PatientName: "",
          CompName: "FRONT-1",
          FKey: row.RxNum,
          LogSource: "None",
          DateTPrevious: null,
          DateService: null,
        },
      ];
      return { body: { Items, Next: null, ServerDateTime: `${today}T09:08:00-08:00` } };
    },
    "POST /rxpats/ErxPage": () => ({ body: { Url: `${address}?once=1` } }),
    "POST /rxpats/ErxRefresh": ({ body }) => {
      const row = one(++last, 0, 4, { PatNum: body.PatNum, SendStatus: "SentElect" });
      rows = [...rows, row];
      event("created", row);
      return {
        body: {
          IsChanged: true,
          CountsStatus: "Asked",
          Counts: { RefillRequests: 1, TransactionErrors: 0, PendingPrescriptions: 2, AsOf: `${today}T09:08:00-08:00` },
          PatientStatus: "Asked",
          Prescriptions: {
            Changed: true,
            New: [{ ExternalId: "1", RxNum: row.RxNum, MedicationPatNum: 1, IsControlled: false }],
            DeletedRxNums: [],
            StoppedMedicationPatNums: [],
          },
        },
      };
    },
    "POST /rxpats/PdmpReport": ({ body }) => {
      if (body.ProgName === "Bamboo") {
        const Scores = [{ ScoreType: "Made-up score", ScoreValue: "120" }];
        return { body: report({ QueryID: "q1", Scores, Message: "One patient was found." }) };
      }
      return { body: report({ Url: address, RxNum: look(body.PatNum, "LogicoyAccess") }) };
    },
    "POST /rxpats/PdmpReportOpen": () => ({ body: report({ Url: address, RxNum: look(912, "BambooAccess") }) }),
  };
}

/** Finds the route of an address: numbers in it stand as {}. */
export function routeOf(routes, method, path) {
  const number = /\/(\d+)(?=\/|$)/.exec(path)?.[1];
  const route = routes[`${method} ${number ? path.replace(`/${number}`, "/{}") : path}`];
  return route && { route, number: Number(number) };
}
