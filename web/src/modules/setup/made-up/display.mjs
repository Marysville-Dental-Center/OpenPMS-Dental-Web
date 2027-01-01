// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up columns of lists, and the tabs of an ortho chart with their fields.

export function makeDisplay({ lists, refuse, check, touch }) {
  const field = (DisplayFieldNum, Description, more = {}) => ({
    DisplayFieldNum,
    InternalName: "",
    ItemOrder: DisplayFieldNum,
    Description,
    ColumnWidth: 100,
    Category: "OrthoChart",
    ChartViewNum: null,
    PickList: "",
    DescriptionOverride: "",
    ...more,
  });
  Object.assign(lists, {
    DisplayFields: [
      ...[
        ["Date", "", 90],
        ["Patient", "Who", 120],
        ["Credits", "", 60],
      ].map(([InternalName, Description, ColumnWidth], at) =>
        field(7601 + at, Description, { InternalName, ColumnWidth, Category: "LimitedCustomStatement" }),
      ),
      field(7621, "Wire up", { DescriptionOverride: "Upper wire", PickList: "None\r\nRound 14" }),
      field(7622, "What was done", { ColumnWidth: 250 }),
      field(7623, "Signed here", { InternalName: "Signature" }),
    ],
    OrthoChartTabs: ["Visits", "Records", "Old chart"].map((TabName, ItemOrder) => ({
      OrthoChartTabNum: 7651 + ItemOrder,
      TabName,
      ItemOrder,
      IsHidden: TabName === "Old chart",
    })),
    OrthoChartTabLinks: [
      [7651, 7621, 0],
      [7651, 7622, 0],
      [7652, 7622, 120],
      [7652, 7623, 0],
    ].map(([OrthoChartTabNum, DisplayFieldNum, ColumnWidthOverride], at) => ({
      OrthoChartTabLinkNum: 7671 + at,
      ItemOrder: at,
      OrthoChartTabNum,
      DisplayFieldNum,
      ColumnWidthOverride,
    })),
  });
  let next = 7700;
  const number = () => {
    next += 1;
    return next;
  };
  const inCategory = (name) => lists.DisplayFields.filter(({ Category }) => Category === name);
  const categories =
    "PatientSelect PatientInformation AccountModule RecallList ChartPatientInformation ProcedureGroupNote TreatmentPlanModule AppointmentBubble AccountPatientInformation StatementMainGrid FamilyRecallGrid AppointmentEdit PlannedAppointmentEdit OutstandingInsReport ArManagerSentGrid ArManagerUnsentGrid ArManagerExcludedGrid LimitedCustomStatement SuperFamilyGridCols AccountModuleServiceDateView ERA".split(
      " ",
    );
  return {
    ...Object.fromEntries(
      categories.flatMap((name) => [
        [`GET /api/v1/displayfields/Categories/${name}`, () => ({ Items: inCategory(name) })],
        [
          `PUT /api/v1/displayfields/Categories/${name}`,
          (_user, { IsDefault, Items = [] }, _number, ifMatch) => {
            check(`displayfields ${name}`, ifMatch);
            const own = IsDefault
              ? []
              : Items.map((one, ItemOrder) => ({ ...field(number(), ""), ...one, ItemOrder, Category: name }));
            lists.DisplayFields = [...lists.DisplayFields.filter(({ Category }) => Category !== name), ...own];
            touch(`displayfields ${name}`);
            return { Items: own };
          },
        ],
      ]),
    ),
    "POST /api/v1/orthocharttabs/Replace": (_user, { Items }) => {
      if (Items.every(({ IsHidden }) => IsHidden)) refuse(422, "no_visible_tab", "At least one has to show.");
      lists.OrthoChartTabs = Items.map((one, ItemOrder) => ({ OrthoChartTabNum: number(), ...one, ItemOrder }));
      return { Items: lists.OrthoChartTabs };
    },
    "POST /api/v1/orthocharttabs/SaveColumns": (_user, { Fields, DeletedFields = [], Tabs }) => {
      const own = Fields.map((one) => ({ ...field(number(), ""), ...one }));
      lists.DisplayFields = [
        ...lists.DisplayFields.filter(
          ({ Category, DisplayFieldNum: key }) =>
            Category !== "OrthoChart" ||
            (!DeletedFields.includes(key) && !own.some(({ DisplayFieldNum }) => DisplayFieldNum === key)),
        ),
        ...own,
      ];
      const numbers = Tabs.map(({ OrthoChartTabNum }) => OrthoChartTabNum);
      lists.OrthoChartTabLinks = [
        ...lists.OrthoChartTabLinks.filter(({ OrthoChartTabNum }) => !numbers.includes(OrthoChartTabNum)),
        ...Tabs.flatMap(({ OrthoChartTabNum, Columns }) =>
          Columns.map(({ Description, ColumnWidthOverride = 0 }, ItemOrder) => ({
            OrthoChartTabLinkNum: number(),
            ItemOrder,
            OrthoChartTabNum,
            DisplayFieldNum: own.find((one) => one.Description === Description).DisplayFieldNum,
            ColumnWidthOverride,
          })),
        ),
      ];
      return { Fields: own, Links: lists.OrthoChartTabLinks };
    },
  };
}
