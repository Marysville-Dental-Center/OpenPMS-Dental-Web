// SPDX-License-Identifier: AGPL-3.0-or-later
// Claims that wait, and what was sent: made up.

/** So many days before a day. */
export const before = (day, count) =>
  new Date(Date.parse(`${day}T12:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);

const people = {
  "Demo, Ines": 912,
  "Demo, Jay": 911,
  "Demo, Leo": 913,
  "Test, Gina": 533,
  "Test, Ben": 655,
  "Model, Carla": 440,
  "Specimen, Finn": 702,
  "Example, Eva": 821,
  "Pattern, Dan": 105,
};
const patNumOf = (name) => people[name] ?? 2000 + name.length;

const missingId = {
  CanSend: false,
  MissingData: ["SubscriberID"],
  Warnings: [],
  Findings: [
    {
      Kind: "Claim",
      IsWarning: false,
      Text: "SubscriberID",
      Message: "The SubscriberID is missing.",
      Place: "insurance plan, Example Dental",
      HowToFix: "enter the ID from the card in the plan, then check again.",
    },
  ],
};
const missingTooth = { CanSend: false, MissingData: ["Tooth number"], Warnings: [], Findings: [] };
const wantsPicture = {
  CanSend: true,
  MissingData: [],
  Warnings: ["X-ray missing"],
  Findings: [
    {
      Kind: "Connection",
      IsWarning: true,
      Text: "X-ray missing",
      Message: "The payer usually asks for an X-ray with EX002.",
      Place: "attachments",
      HowToFix: "attach the image, or send without it.",
    },
  ],
};

const sentText = [
  "ISA*00*          *00*          *ZZ*EXAMPLE        *ZZ*SAMPLECH       *261230*1652*^*00501*000001877*0*T*:~",
  "GS*HC*EXAMPLE*SAMPLECH*20261230*1652*1877*X*005010X224A2~",
  "ST*837*0005*005010X224A2~",
  "NM1*85*2*EXAMPLE DENTAL PRACTICE*****XX*1000000004~",
  "NM1*IL*1*SKETCH*RITA****MI*TEST0000~",
  "CLM*48790*240***11:B:1*Y*A*Y*Y~",
  "DTP*472*D8*20261229~",
].join("\n");
const refusedText = ["AK2*837*0005~", "IK3*NM1*12*2010BA*8~", "IK4*9*67*7*TEST0000~", "IK5*R*5~"].join("\n");

export function claimAnswers(today, Refusal, notOurs) {
  const claim = (ClaimNum, PatName, back, CarrierName, ProvTreat, ProcCodes, more = {}) => ({
    ClaimNum,
    PatNum: patNumOf(PatName),
    PatName,
    ClaimStatus: "W",
    DateService: before(today, back),
    CarrierName,
    CarrierNum: 41,
    ClinicNum: null,
    ProvTreat,
    MedType: "Dental",
    ClearinghouseNum: 1,
    NoSendElect: "SendElect",
    Ordinal: 1,
    CanSendElect: true,
    ProcCodes,
    CustomTracking: null,
    HasIcd9: false,
    UnconfirmedSend: null,
    LegacySend: null,
    SecDateTEdit: `${today}T07:00:00-08:00`,
    ...more,
  });
  let waiting = [
    claim(48901, "Demo, Ines", 0, "Sample Insurance", 21, ["EX001", "EX002"]),
    claim(48902, "Demo, Leo", 0, "Sample Insurance", 24, ["EX003"]),
    claim(48903, "Test, Gina", 1, "Example Dental", 22, ["EX002"]),
    claim(48904, "Test, Ben", 1, "Sample Insurance", 21, ["EX001"]),
    claim(48905, "Model, Carla", 1, "Pattern Mutual", 23, ["EX003", "EX004"], { Ordinal: 2 }),
    claim(48906, "Specimen, Finn", 1, "Sample Insurance", 21, ["EX002"]),
    claim(48907, "Example, Eva", 1, "Example Dental", 24, ["EX003"]),
    claim(48908, "Pattern, Dan", 2, "Sample Insurance", 22, ["EX001", "EX004"]),
    claim(48909, "Trial, Nora", 2, "Pattern Mutual", 21, ["EX002"]),
    claim(48910, "Mock, Hugo", 2, "Sample Insurance", 23, ["EX003"]),
    claim(48911, "Proof, Vera", 2, "Example Dental", 22, ["EX001"]),
    claim(48912, "Dummy, Paul", 3, "Sample Insurance", 21, ["EX004"], { Ordinal: 0 }),
    claim(48913, "Draft, Lena", 3, "Pattern Mutual", 24, ["EX003"]),
    claim(48914, "Blank, Otto", 3, "Paper Plan Ltd.", 22, ["EX002"], { CanSendElect: false, ClearinghouseNum: null }),
  ];
  const found = { 48903: missingId, 48906: wantsPicture, 48911: missingTooth };
  const check = (ClaimNum) => ({
    ClaimNum,
    CanSend: true,
    MissingData: [],
    Warnings: [],
    Findings: [],
    ...found[ClaimNum],
  });

  const sent = (EtransNum, back, time, Etype, PatName, CarrierName, AckCode, more = {}) => ({
    EtransNum,
    DateTimeTrans: `${before(today, back)}T${time}:00-08:00`,
    Etype,
    PatNum: PatName ? patNumOf(PatName) : null,
    PatName,
    CarrierName,
    Clearinghouse: Etype === "ClaimPrinted" ? "" : "Sample Clearinghouse",
    ClaimNum: PatName ? EtransNum + 40_000 : null,
    AckCode,
    Note: "",
    UserNum: 1,
    OfficeSequenceNumber: 0,
    CarrierTransCounter: 0,
    TranSetId835: "",
    EtransMessageTextNum: EtransNum,
    ...more,
  });
  // The oldest first, as the API answers.
  let history = [
    sent(8001, 3, "16:40", "ClaimSent", "Dummy, Paul", "Sample Insurance", "A"),
    sent(8002, 3, "16:40", "ClaimSent", "Trial, Nora", "Pattern Mutual", "R", { Note: "Provider NPI missing" }),
    sent(8003, 2, "17:03", "ClaimSent", "Specimen, Finn", "Sample Insurance", "A"),
    sent(8004, 2, "17:03", "ClaimSent", "Test, Ben", "Sample Insurance", "A"),
    sent(8005, 2, "17:03", "ClaimSent", "Example, Eva", "Example Dental", "A"),
    sent(8006, 2, "17:04", "Ack_Interchange", "", "", "A"),
    sent(8007, 1, "11:20", "StatusNotify_277", "Pattern, Dan", "Sample Insurance", ""),
    sent(700, 1, "13:15", "ERA_835", "", "Sample Insurance", ""),
    sent(8008, 1, "16:31", "ClaimPrinted", "Blank, Otto", "Paper Plan Ltd.", ""),
    sent(8009, 1, "16:52", "ClaimSent", "Model, Carla", "Pattern Mutual", "A"),
    sent(8010, 1, "16:52", "ClaimSent", "Sketch, Rita", "Example Dental", "R", { Note: "SubscriberID not found" }),
    sent(8011, 1, "16:52", "ClaimSent", "Demo, Jay", "Sample Insurance", "A"),
    sent(8012, 1, "16:52", "ClaimSent", "Demo, Ines", "Sample Insurance", "A"),
    sent(8013, 0, "07:40", "TextReport", "", "", "", { Note: "Report of yesterday" }),
    sent(8014, 0, "08:41", "ClaimSent", "Mock, Hugo", "Sample Insurance", ""),
  ];
  const heldClaims = [
    claim(48830, "Demo, Ines", 3, "Sample Insurance", 21, ["EX001"]),
    claim(48822, "Test, Ben", 4, "Sample Insurance", 21, ["EX001"]),
    claim(48819, "Draft, Lena", 4, "Pattern Mutual", 24, ["EX003"]),
    claim(48828, "Blank, Otto", 3, "Paper Plan Ltd.", 22, ["EX002"]),
    claim(48829, "Example, Eva", 3, "Paper Plan Ltd.", 24, ["EX003"]),
    claim(48817, "Dummy, Paul", 5, "Paper Plan Ltd.", 21, ["EX004"]),
    claim(48824, "Pattern, Dan", 3, "Sample Insurance", 22, ["EX001"]),
    claim(48818, "Mock, Hugo", 4, "Example Dental", 23, ["EX003"]),
    claim(48741, "Specimen, Finn", 21, "Sample Insurance", 21, ["EX002"]),
    claim(48655, "Model, Carla", 49, "Pattern Mutual", 23, ["EX002"]),
  ];
  const notes = new Map();
  const take = (nums) => {
    const gone = waiting.filter(({ ClaimNum }) => nums.includes(ClaimNum));
    waiting = waiting.filter((one) => !gone.includes(one));
    return gone;
  };
  return Object.entries({
    "GET /claims/ToSend": ({ query }) => {
      // With numbers it names any claims, also those that were sent: the page of the claims held asks so.
      const nums = query.getAll("ClaimNums").flatMap((one) => one.split(",").map(Number));
      const Items = nums.length > 0 ? heldClaims.filter(({ ClaimNum }) => nums.includes(ClaimNum)) : waiting;
      return { Items, Covers: { PatNums: [...new Set(Items.map((one) => one.PatNum))] } };
    },
    "GET /claims/Owner": () => ({
      LegacyProgram: false,
      PreferenceExists: true,
      InFlight: { ClaimsQueued: 0, DeliveriesOpen: 0, ImportsRunning: false },
    }),
    "POST /claims/Validate": ({ body }) => ({ Items: body.ClaimNums.map(check) }),
    "POST /claims/Send": ({ body }) => {
      const gone = waiting.filter(({ ClaimNum }) => body.ClaimNums.includes(ClaimNum));
      if (gone.length < body.ClaimNums.length)
        throw new Refusal(409, "already_sent", "Already sent", { detail: "One of these claims was sent already." });
      if (gone.some(({ ClaimNum }) => found[ClaimNum]?.CanSend === false))
        throw new Refusal(422, "claims_invalid", "A claim misses something");
      take(body.ClaimNums);
      history = [
        ...history,
        ...gone.map((one, at) => sent(8100 + at, 0, "09:10", "ClaimSent", one.PatName, one.CarrierName, "")),
      ];
      return { Claims: gone.map(({ ClaimNum }) => ({ ClaimNum, ClaimStatus: "S" })), BatchNum: 12 };
    },
    "GET /claims/{}/Edit": ({ nums }) => ({ ClaimNum: nums[0], Claim: { ClaimNum: nums[0], ETag: `"c${nums[0]}"` } }),
    "POST /claims/{}/Delete": ({ nums }) => void take(nums),
    "GET /claims/History": ({ query }) => {
      const [from, to] = [query.get("DateFrom") ?? "", query.get("DateTo") ?? ""];
      const kinds = query.getAll("Types").flatMap((one) => one.split(","));
      const Items = history.filter(
        (one) =>
          one.DateTimeTrans.slice(0, 10) >= from &&
          one.DateTimeTrans.slice(0, 10) <= to &&
          (kinds.length === 0 || kinds.includes(one.Etype)),
      );
      return { Items, ItemsNext: null };
    },
    "GET /etranss/{}/Edit": ({ nums }) => {
      const one = history.find(({ EtransNum }) => EtransNum === nums[0]);
      if (!one) return notOurs;
      const isRefused = one.AckCode === "R";
      const row = (EtransNum, more) => ({
        EtransNum,
        DateTimeTrans: one.DateTimeTrans,
        ClearingHouseNum: 1,
        Etype: one.Etype,
        ClaimNum: one.ClaimNum,
        PatNum: one.PatNum,
        BatchNumber: 1877,
        TransSetNum: 5,
        AckCode: one.AckCode,
        CarrierNameRaw: one.CarrierName,
        UserNum: 1,
        ETag: `"${EtransNum}.${notes.get(EtransNum) ?? ""}"`,
        ...more,
        Note: notes.get(EtransNum) ?? more.Note,
      });
      return {
        Etrans: row(one.EtransNum, { Note: isRefused ? "" : one.Note, MessageText: sentText }),
        Ack: one.AckCode
          ? row(one.EtransNum + 20_000, {
              Etype: "Acknowledge_997",
              Note: one.Note,
              MessageText: isRefused ? refusedText : "AK2*837*0005~\nIK5*A~",
            })
          : null,
        Claim: one.ClaimNum
          ? { ClaimNum: one.ClaimNum, DateService: before(today, 2), CarrierName: one.CarrierName }
          : null,
        IsClaimGone: false,
        HasErasNotListed: false,
        BenefitAnswer: null,
        Covers: { PatNums: one.PatNum ? [one.PatNum] : [] },
      };
    },
    "POST /etranss/{}/Note": ({ nums, body }) => {
      if (!history.some(({ EtransNum }) => [EtransNum, EtransNum + 20_000].includes(nums[0]))) return notOurs;
      if (body.Note !== undefined) notes.set(nums[0], body.Note);
      return { EtransNum: nums[0], Note: body.Note };
    },
    "POST /etranss/UndoClaimSend": ({ body }) => {
      const back = history.filter(({ EtransNum }) => body.EtransNums.includes(EtransNum));
      waiting = [...waiting, ...back.map((one) => claim(one.ClaimNum, one.PatName, 4, one.CarrierName, 21, ["EX001"]))];
      return { ClaimNums: back.map(({ ClaimNum }) => ClaimNum) };
    },
  });
}
