// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up lab orders, reports of a laboratory, and results of 2011. What is saved stays until the server ends.

const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
const hl7 = (day, time = "113000") => day.replaceAll("-", "") + time;
const root = "2.16.840.1.113883.3.0000";

/** `refuse(status, code, title)` makes a refusal, `change` tells an event. */
export function makeLabs({ today, refuse, change }) {
  let last = 900;
  let version = 1;
  const collected = plus(today, -49);
  const result = (name, value, units, range, flags = "", note = "") => ({
    EhrLabResultNum: ++last,
    ValueType: "NM",
    ObservationIdentifierID: `EX-${last}`,
    ObservationIdentifierText: name,
    ObservationIdentifierCodeSystemName: "LN",
    ObservationValueNumeric: value,
    UnitsID: units,
    ReferenceRange: range,
    AbnormalFlags: flags,
    ObservationResultStatus: "F",
    ObservationDateTime: hl7(collected),
    PerformingOrganizationName: "Sample Medical Laboratory",
    PerformingOrganizationAddressCity: "Sampletown",
    PerformingOrganizationAddressStateOrProvince: "OR",
    PerformingOrganizationAddressZipOrPostalCode: "97000",
    Notes: note ? [{ EhrLabNoteNum: ++last, Comments: note }] : [],
  });
  const order = (EhrLabNum, number, test, day, Results, more = {}) => ({
    EhrLabNum,
    PatNum: 912,
    PlacerOrderNum: String(number),
    PlacerOrderUniversalID: root,
    PlacerOrderUniversalIDType: "ISO",
    FillerOrderNum: "",
    UsiID: `EX-${number}`,
    UsiText: test,
    UsiCodeSystemName: "LN",
    OrderingProviderID: "1",
    OrderingProviderIdentifierTypeCode: "PRN",
    OrderingProviderLName: "Example",
    OrderingProviderFName: "",
    ObservationDateTimeStart: hl7(day),
    ResultDateTime: Results.length > 0 ? hl7(plus(day, 2), "160500") : "",
    ResultStatus: Results.length > 0 ? "F" : "O",
    Notes: [],
    Results,
    CopyTos: [],
    ClinicalInfos: [],
    Specimens: [{ EhrLabSpecimenNum: ++last, SpecimenTypeText: "Made-up blood", Conditions: [], RejectReasons: [] }],
    etag: '"o1"',
    images: [],
    ...more,
  });
  let orders = [
    order(
      1,
      1003,
      "Sample blood count",
      collected,
      [
        result("Sample value A", 13.9, "g/dL", "12.0 - 16.0"),
        result("Sample value B", 11.8, "10³/µL", "4.0 - 11.0", "H", "A little above, look again in 3 months"),
        result("Sample value C", 240, "10³/µL", "150 - 400"),
        result("Sample value D", 4.6, "10⁶/µL", "3.9 - 5.2"),
      ],
      { images: [5021], Notes: [{ EhrLabNoteNum: 890, Comments: "Made-up note^Fasting since the evening" }] },
    ),
    order(2, 1002, "Sample clotting test", collected, []),
    order(3, 1001, "Sample sugar test", plus(today, -2768), [result("Sample sugar", 92, "mg/dL", "70 - 99")], {
      ParentPlacerOrderNum: "1003",
      ParentPlacerOrderUniversalID: root,
    }),
  ];
  const panels = [
    { LabPanelNum: 1, PatNum: 912, ServiceName: "Sample fats of 2011", LabNameAddress: "Old Trial Lab, Sampletown" },
  ];
  const panelResults = [
    ["Sample fat 1", "162", "<200", "Normal"],
    ["Sample fat 2", "31", ">=40", "Below"],
  ].map(([TestName, ObsValue, ObsRange, AbnormalFlag], index) => ({
    LabResultNum: index + 1,
    LabPanelNum: 1,
    DateTimeTest: "2011-09-20T08:30:00-07:00",
    TestID: `EX-F${index + 1}`,
    TestName,
    ObsValue,
    ObsUnits: "mg/dL",
    ObsRange,
    AbnormalFlag,
  }));

  const time = (day, clock) => `${day}T${clock}:00-08:00`;
  const med = (MedLabNum, PatNum, SpecimenID, test, more = {}) => ({
    MedLabNum,
    PatNum,
    ProvNum: 1,
    SpecimenID,
    SpecimenIDFiller: `F${SpecimenID}`,
    PatIDLab: `P${SpecimenID}`,
    PatFasting: "Yes",
    TotalVolume: "",
    ObsTestID: `T${MedLabNum}`,
    ObsTestDescript: test,
    ActionCode: "None",
    ClinicalInfo: "",
    DateTimeCollected: time(collected, "11:30"),
    DateTimeEntered: time(plus(collected, 1), "08:10"),
    DateTimeReported: time(plus(collected, 2), "16:05"),
    OrderingProvLName: "Example",
    OrderingProvFName: "D",
    OrderingProvNPI: "",
    ResultStatus: "F",
    NotePat: "",
    NoteLab: "",
    FileName: `made-up-${SpecimenID}.txt`,
    OriginalPIDSegment: "PID|1||||Demo^Ines||19790314|F",
    ETag: '"m1"',
    PatientDifference: null,
    ...more,
  });
  let meds = [
    med(15, 913, "S-4300", "Sample liver test"),
    med(11, 912, "S-4401", "Sample blood count", { NoteLab: "Made-up remark of the laboratory." }),
    med(12, 912, "S-4401", "Sample sugar test", { ActionCode: "G" }),
    med(13, 912, "S-4388", "Sample clotting test", {
      ResultStatus: "P",
      PatientDifference: "Birthdate",
      OriginalPIDSegment: "PID|1||||Demo^Ines||19800314|F",
    }),
    med(14, null, "S-4410", "Sample allergy test", {
      DateTimeReported: time(plus(today, -2), "10:20"),
      OriginalPIDSegment: "PID|1||||Nobody^Made Up||19660606|F",
    }),
  ];
  const medResult = (MedLabResultNum, MedLabNum, ObsText, ObsValue, more = {}) => ({
    MedLabResultNum,
    MedLabNum,
    ObsID: `R${MedLabResultNum}`,
    ObsText,
    ObsValue,
    ObsUnits: "g/dL",
    ReferenceRange: "12.0 - 16.0",
    AbnormalFlag: "None",
    ResultStatus: "F",
    DateTimeObs: time(plus(collected, 2), "15:00"),
    DocNum: null,
    Note: "",
    FacilityNums: [1],
    ...more,
  });
  let medResults = [
    medResult(101, 11, "Sample value A", "13.9"),
    medResult(102, 11, "Sample value B", "17.4", { AbnormalFlag: "HH", Note: "Made-up note: look again soon" }),
    medResult(103, 11, "Sample value never done", ""),
    medResult(104, 12, "Sample sugar", "92", { ObsUnits: "mg/dL", ReferenceRange: "70 - 99", FacilityNums: [2] }),
    medResult(105, 13, "Sample clotting", "Negative", { AbnormalFlag: "NEG", ObsUnits: "", ReferenceRange: "" }),
    medResult(106, 14, "Sample grass", "Positive", { AbnormalFlag: "POS", ObsUnits: "", ReferenceRange: "" }),
  ];
  const facility = (MedLabFacilityNum, FacilityName) => ({
    MedLabFacilityNum,
    FacilityName,
    Address: `${MedLabFacilityNum} Invented Road`,
    City: "Sampletown",
    State: "OR",
    Zip: "97000",
    Phone: "(503)555-0171",
    DirectorFName: "Made",
    DirectorLName: "Up",
    DirectorTitle: "MD",
  });
  const facilities = [facility(1, "Sample Medical Laboratory"), facility(2, "Trial Laboratory")];

  const ServerDateTime = `${today}T09:08:00-08:00`;
  const page = (Items) => ({ body: { Items, HasMore: false, ServerDateTime } });
  const plain = ({ etag: _, images: __, ...one }) => one;
  const find = (number) => {
    const found = orders.find((one) => one.EhrLabNum === number);
    if (!found) throw refuse(404, "not_found", "Not found");
    return found;
  };
  const checked = ({ etag }, { headers }) => {
    if (headers["if-match"] !== etag) throw refuse(412, "precondition_failed", "Changed meanwhile");
  };
  const told = (type, Key, PatNum) => change({ Type: type, Resource: type.split(".")[0], Key, PatNum });
  const sameReport = (number) => {
    const one = meds.find((each) => each.MedLabNum === number);
    if (!one) throw refuse(404, "not_found", "Not found");
    return meds.filter((each) => each.SpecimenID === one.SpecimenID && each.PatNum === one.PatNum);
  };
  /** Each row that is to stay as it was, with what is sent for it. */
  const merged = (before, sent, key) =>
    sent.map((row) => {
      const stored = before?.find((one) => one[key] === row[key]);
      if (row[key] && !stored) throw refuse(400, "invalid", "Unknown row");
      return { ...stored, ...row, [key]: row[key] ?? ++last };
    });
  const save = ({ EhrLabNum, AutoOrderNumber, IsNewOrder: _, Notes, Results, ...fields }) => {
    const before = EhrLabNum ? find(EhrLabNum) : undefined;
    const { CopyTos: __, ClinicalInfos: ___, Specimens: ____, ...others } = fields;
    const number = EhrLabNum ?? ++last;
    return {
      ...(before ?? order(number, "", "", today, [], { Specimens: [], ObservationDateTimeStart: "" })),
      ...others,
      ...(AutoOrderNumber && { PlacerOrderNum: String(1000 + last), PlacerOrderUniversalID: root }),
      EhrLabNum: number,
      Notes: merged(before?.Notes, Notes, "EhrLabNoteNum"),
      Results: merged(before?.Results, Results, "EhrLabResultNum").map((one, index) => ({
        ...one,
        Notes: merged(
          before?.Results.find((each) => each.EhrLabResultNum === one.EhrLabResultNum)?.Notes,
          Results[index].Notes,
          "EhrLabNoteNum",
        ),
      })),
      etag: `"o${++version}"`,
    };
  };
  return {
    "GET /ehrlabs": ({ query }) => {
      const number = query.get("OrderNumber");
      return page(
        orders
          .filter((one) => (number ? one.PlacerOrderNum === number : one.PatNum === Number(query.get("PatNum"))))
          .map(({ Results, ...one }) => ({ ...plain(one), ResultCount: Results.length })),
      );
    },
    "GET /ehrlabs/{}/Whole": ({ number }) => ({ body: plain(find(number)), etag: find(number).etag }),
    "POST /ehrlabs/Save": ({ body, request }) => {
      if (body.EhrLabNum) checked(find(body.EhrLabNum), request);
      const taken = orders.find(
        (one) => body.PlacerOrderNum && one.PlacerOrderNum === body.PlacerOrderNum && one.EhrLabNum !== body.EhrLabNum,
      );
      if (taken) throw refuse(409, "order_number_taken", "Taken");
      const stored = save(body);
      orders = [...orders.filter((one) => one.EhrLabNum !== stored.EhrLabNum), stored];
      told("ehrlab.updated", stored.EhrLabNum, stored.PatNum);
      return { body: plain(stored), etag: stored.etag };
    },
    "DELETE /ehrlabs/{}": ({ number, request }) => {
      const one = find(number);
      checked(one, request);
      orders = orders.filter((each) => each !== one);
      told("ehrlab.deleted", number, one.PatNum);
      return { body: undefined };
    },
    "GET /ehrlabimages": ({ query }) =>
      page(find(Number(query.get("EhrLabNum"))).images.map((DocNum, index) => ({ EhrLabImageNum: index + 1, DocNum }))),
    "POST /ehrlabs/{}/Images": ({ number, body }) => {
      const order = find(number);
      const [there, was] = [order.images ?? [], body.IsWaitingOld ? [-1] : body.DocNumsOld].map(
        (all) => all && [...all].sort(),
      );
      if (was && `${there}` !== `${was}`) throw refuse(409, "changed_elsewhere", "Changed by somebody else");
      order.images = body.IsWaiting ? [-1] : body.DocNums;
      told("ehrlab.updated", number, 912);
      return { body: { EhrLabNum: number, IsWaiting: body.IsWaiting, DocNums: body.DocNums } };
    },
    "GET /labpanels": ({ query }) => page(panels.filter((one) => one.PatNum === Number(query.get("PatNum")))),
    "GET /labresults": ({ query }) => page(query.get("PatNum") === "912" ? panelResults : []),
    "GET /medlabs/Orders": ({ query }) => {
      const unmatched = query.get("Unmatched");
      const wanted = Number(query.get("PatNum"));
      const [from, to] = [query.get("DateFrom") ?? "", query.get("DateTo") ?? "9999"];
      const own = meds
        .filter((one) => (one.PatNum ? unmatched !== "Only" && (!wanted || one.PatNum === wanted) : unmatched))
        .filter(({ DateTimeReported }) => DateTimeReported >= from && DateTimeReported.slice(0, 10) <= to);
      const Items = own
        .filter((one, index) => own.findIndex((each) => each.SpecimenID === one.SpecimenID) === index)
        .map((one) => ({
          ...one,
          LName: one.PatNum ? (one.PatNum === 912 ? "Demo" : "Sample") : "",
          FName: one.PatNum ? (one.PatNum === 912 ? "Ines" : "Otto") : "",
          MiddleI: "",
          ClinicNum: null,
          IsPreliminary: one.ResultStatus === "P",
          ObsTestDescripts: own
            .filter((each) => each.SpecimenID === one.SpecimenID)
            .map((each) => each.ObsTestDescript),
        }))
        .toSorted((one, other) => other.DateTimeReported.localeCompare(one.DateTimeReported));
      return { body: { Items, Count: Items.length, Next: null, Covers: { PatNums: [] }, ServerDateTime } };
    },
    "GET /medlabs/{}/Report": ({ number }) => {
      const Reports = sameReport(number);
      const { PatNum } = Reports[0];
      const Results = medResults.filter((one) => Reports.some((each) => each.MedLabNum === one.MedLabNum));
      const person = { PatNum, LName: "Demo", FName: "Ines", MiddleI: "", Preferred: "", SSN: "", Gender: "Female" };
      return {
        body: {
          Reports,
          Results,
          Facilities: facilities.filter((one) =>
            Results.some((each) => each.FacilityNums.includes(one.MedLabFacilityNum)),
          ),
          Patient: PatNum ? person : null,
          Covers: { PatNums: PatNum ? [PatNum] : [] },
          ServerDateTime,
        },
      };
    },
    "GET /medlabs/{}/Message": ({ number }) => ({
      body: {
        Text: `MSH|^~\\&|MADE UP|LAB\r${meds.find((one) => one.MedLabNum === number)?.OriginalPIDSegment}\r`,
        ModifiedAt: time(plus(collected, 2), "16:06"),
      },
    }),
    "GET /medlabresults/{}/History": ({ number }) => {
      const one = medResults.find((each) => each.MedLabResultNum === number);
      return page([one, { ...one, MedLabResultNum: 999, ResultStatus: "P", ObsValue: "16.9", AbnormalFlag: "H" }]);
    },
    "POST /medlabs/{}/Patient": ({ number, body }) => {
      const Items = sameReport(number).map((one) => ({ ...one, PatNum: body.PatNum, PatientDifference: null }));
      meds = meds.map((one) => Items.find((each) => each.MedLabNum === one.MedLabNum) ?? one);
      told("medlab.updated", number, body.PatNum);
      return { body: { Items, FilesNotMoved: 0 } };
    },
    "POST /medlabs/{}/Provider": ({ number, body }) => {
      const Items = sameReport(number).map((one) => ({ ...one, ProvNum: body.ProvNum }));
      meds = meds.map((one) => Items.find((each) => each.MedLabNum === one.MedLabNum) ?? one);
      told("medlab.updated", number, Items[0].PatNum);
      return { body: { Items } };
    },
    "POST /medlabs/{}/DeleteReport": ({ number }) => {
      const gone = sameReport(number);
      meds = meds.filter((one) => !gone.includes(one));
      medResults = medResults.filter((one) => !gone.some((each) => each.MedLabNum === one.MedLabNum));
      told("medlab.deleted", number, gone[0].PatNum);
      return { body: { Deleted: gone.length, DocumentsLeft: 0 } };
    },
    "GET /oidinternals": () => page([{ OIDInternalNum: 1, IDType: "Provider", IDRoot: `${root}.1` }]),
  };
}

/** Finds the route of an address: numbers in it stand as {}. */
export function routeOf(routes, method, path) {
  const number = /\/(\d+)(?=\/|$)/.exec(path)?.[1];
  const route = routes[`${method} ${number ? path.replace(`/${number}`, "/{}") : path}`];
  return route && { route, number: Number(number) };
}
