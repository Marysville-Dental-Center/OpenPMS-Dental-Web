// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up auto codes, code groups and procedure buttons.

/** One blue square of 20 by 20. */
const square =
  "iVBORw0KGgoAAAANSUhEUgAAABQAAAAUCAIAAAAC64paAAAAGklEQVR42mOQjb5NNmIY1TyqeVTzqOaB1QwASycRz5qdmMcAAAAASUVORK5CYII=";

export function makeChart({ lists, refuse, check, touch, table }) {
  lists.Defs.push(
    ...["Made-up general", "Made-up crowns"].map((ItemName, at) => ({
      DefNum: 3951 + at,
      Category: "ProcButtonCats",
      ItemOrder: at,
      ItemName,
      ItemValue: "",
      ItemColor: 0,
      IsHidden: false,
      Supp: "",
    })),
  );
  const autoCodes = new Map([
    [
      7101,
      {
        AutoCodeNum: 7101,
        Description: "Made-up filling",
        IsHidden: false,
        LessIntrusive: false,
        Items: [
          { AutoCodeItemNum: 7201, CodeNum: 5503, Conditions: ["Anterior"] },
          { AutoCodeItemNum: 7202, CodeNum: 5504, Conditions: ["Posterior"] },
        ],
      },
    ],
    [7102, { AutoCodeNum: 7102, Description: "Old one", IsHidden: true, LessIntrusive: false, Items: [] }],
  ]);
  const buttons = new Map([
    [
      7301,
      {
        ProcButtonNum: 7301,
        Description: "Made-up check",
        ItemOrder: 0,
        Category: 3951,
        ButtonImage: square,
        IsMultiVisit: false,
        Codes: [{ CodeNum: 5501, Visit: null }],
        AutoCodeNums: [],
      },
    ],
    [
      7302,
      {
        ProcButtonNum: 7302,
        Description: "Filling in two visits",
        ItemOrder: 1,
        Category: 3951,
        ButtonImage: "",
        IsMultiVisit: true,
        Codes: [{ CodeNum: 5502, Visit: 1 }],
        AutoCodeNums: [7101],
      },
    ],
  ]);
  const show = () => {
    lists.AutoCodes = [...autoCodes.values()].map(({ Items: _, ...one }) => one);
    lists.AutoCodeItems = [...autoCodes.values()].flatMap(({ AutoCodeNum, Items }) =>
      Items.map(({ AutoCodeItemNum, CodeNum }) => ({ AutoCodeItemNum, AutoCodeNum, CodeNum })),
    );
    lists.ProcButtons = [...buttons.values()].map(({ Codes: _, AutoCodeNums: __, ...one }) => one);
    lists.ProcButtonItems = [...buttons.values()].flatMap(({ ProcButtonNum, Codes, AutoCodeNums }) =>
      [...Codes, ...AutoCodeNums.map((AutoCodeNum) => ({ AutoCodeNum }))].map(({ CodeNum, AutoCodeNum }, at) => ({
        ProcButtonItemNum: ProcButtonNum * 10 + at,
        ProcButtonNum,
        CodeNum: CodeNum ?? null,
        AutoCodeNum: AutoCodeNum ?? null,
        ItemOrder: at,
      })),
    );
  };
  show();
  let next = 7400;
  const number = (given) => {
    next += 1;
    return given ?? next;
  };
  const group = (CodeGroupNum, GroupName, ProcCodes, CodeGroupFixed, more = {}) => ({
    CodeGroupNum,
    GroupName,
    ProcCodes,
    ItemOrder: 0,
    CodeGroupFixed,
    IsHidden: false,
    ShowInAgeLimit: false,
    ShowInFrequency: true,
    ShowInOther: false,
    ShowInHistory: false,
    HistProcCode: "",
    IsPerioFourQuads: false,
    ...more,
  });
  let groups = [
    group(7501, "Made-up exams", "EX501", "Exam", { ShowInHistory: true, HistProcCode: "EX501" }),
    group(7502, "Made-up fillings", "EX503-EX504", "None"),
    group(7503, "Old group", "EX505", "None", { IsHidden: true }),
  ];
  // `table` reads its rows from the lists; this is none of the practice's lists.
  Object.defineProperty(lists, "Quicks", {
    value: [
      { ProcButtonQuickNum: 1, Description: "Fillings", CodeValue: "", Surf: "", YPos: 0, ItemOrder: 0, IsLabel: true },
      {
        ProcButtonQuickNum: 2,
        Description: "MO",
        CodeValue: "EX503",
        Surf: "MO",
        YPos: 0,
        ItemOrder: 1,
        IsLabel: false,
      },
      {
        ProcButtonQuickNum: 3,
        Description: "Check",
        CodeValue: "EX501",
        Surf: "",
        YPos: 1,
        ItemOrder: 0,
        IsLabel: false,
      },
    ],
  });
  const whole = (path, rows, key) => ({
    [`GET /api/v1/${path}/{}/Whole`]: (_user, _given, at) => structuredClone(rows.get(at)),
    [`POST /api/v1/${path}/Save`]: (_user, body, _number, ifMatch) => {
      if (body[key]) check(`${path} ${body[key]}`, ifMatch);
      const at = number(body[key]);
      rows.set(at, { ItemOrder: rows.size, ...rows.get(at), ...body, [key]: at });
      show();
      touch(`${path} ${at}`);
      return structuredClone(rows.get(at));
    },
  });
  return {
    ...whole("autocodes", autoCodes, "AutoCodeNum"),
    "DELETE /api/v1/autocodes/{}": (_user, _given, key) => {
      if ([...buttons.values()].some(({ AutoCodeNums }) => AutoCodeNums.includes(key)))
        throw refuse(409, "in_use", "A procedure button uses it");
      autoCodes.delete(key);
      show();
    },
    "POST /api/v1/autocodes/Reset": () => undefined,
    ...whole("procbuttons", buttons, "ProcButtonNum"),
    "DELETE /api/v1/procbuttons/{}": (_user, _given, key) => {
      buttons.delete(key);
      show();
    },
    "POST /api/v1/procbuttons/Reset": () => undefined,
    "POST /api/v1/procbuttons/Reorder": (_user, { Items }) => {
      for (const { ProcButtonNum, ItemOrder } of Items) buttons.get(ProcButtonNum).ItemOrder = ItemOrder;
      show();
    },
    ...table("procbuttonquicks", "Quicks", "ProcButtonQuickNum"),
    "GET /api/v1/procbuttonquicks": () => ({ Items: [...lists.Quicks], Next: null }),
    "GET /api/v1/codegroups/All": () => ({ Items: structuredClone(groups) }),
    "GET /api/v1/codegroups/Reset": () => ({ Items: [{ CodeGroupNum: 7501, CountBenefits: 12 }] }),
    "POST /api/v1/codegroups/Reset": () => ({
      CountCreated: 9,
      CountDeleted: 2,
      CountKeptRetired: 0,
      CountBenefitsRepointed: 12,
      CountProcCodesKept: 0,
    }),
    "PUT /api/v1/codegroups": (_user, { Items }, _number, ifMatch) => {
      check("codegroups all", ifMatch);
      groups = Items.map((one, ItemOrder) => ({ ...one, CodeGroupNum: number(one.CodeGroupNum), ItemOrder }));
      touch("codegroups all");
      return { Items: structuredClone(groups) };
    },
  };
}
