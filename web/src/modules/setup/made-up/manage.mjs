// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up rows for the pages of Setup > Manage.

const automation = (AutomationNum, Description, Autotrigger, AutoAction, more = {}) => ({
  AutomationNum,
  Description,
  Autotrigger,
  ProcCodes: "",
  AutoAction,
  SheetDefNum: null,
  CommType: null,
  MessageContent: "",
  AptStatus: "None",
  AppointmentTypeNum: null,
  PatStatus: "Patient",
  ...more,
});

export function makeManage({ lists, check, touch }) {
  let next = 8500;
  lists.Automations = [
    automation(8301, "Missed, adults", "ApptBreak", "PatRestrictApptSchedTrue"),
    automation(8302, "Made-up reminder", "PatientOpen", "PopUp", {
      MessageContent: "Made-up: ask for the new address",
    }),
    automation(8303, "After an example", "ProcedureComplete", "CreateCommlog", {
      ProcCodes: "EX001",
      CommType: 3951,
      MessageContent: "Made-up note",
    }),
  ];
  lists.AutomationConditions = [
    {
      AutomationConditionNum: 8401,
      AutomationNum: 8301,
      CompareField: "Age",
      Comparison: "GreaterThan",
      CompareString: "17",
    },
  ];
  lists.Defs.push({
    DefNum: 3951,
    Category: "CommLogTypes",
    ItemOrder: 1,
    ItemName: "Made-up kind",
    ItemValue: "",
    ItemColor: 0,
    IsHidden: false,
    Supp: "",
  });
  const wholeOf = (number) => ({
    ...lists.Automations.find(({ AutomationNum }) => AutomationNum === number),
    Conditions: lists.AutomationConditions.filter(({ AutomationNum }) => AutomationNum === number),
  });
  return {
    "GET /api/v1/automations/{}/Whole": (_user, _given, number) => wholeOf(number),
    "POST /api/v1/automations/Save": (_user, { Conditions, AutomationNum, ...row }, _number, ifMatch) => {
      if (AutomationNum) check(`automations ${AutomationNum}`, ifMatch);
      const number = AutomationNum || ++next;
      const at = lists.Automations.findIndex((one) => one.AutomationNum === number);
      const now = { ...lists.Automations[at], ...row, AutomationNum: number };
      if (at < 0) lists.Automations.push(now);
      else lists.Automations[at] = now;
      lists.AutomationConditions = [
        ...lists.AutomationConditions.filter((one) => one.AutomationNum !== number),
        ...Conditions.map((one) => ({ AutomationConditionNum: ++next, ...one, AutomationNum: number })),
      ];
      touch(`automations ${number}`);
      return wholeOf(number);
    },
    "DELETE /api/v1/automations/{}": (_user, _given, number, ifMatch) => {
      check(`automations ${number}`, ifMatch);
      lists.Automations = lists.Automations.filter(({ AutomationNum }) => AutomationNum !== number);
    },
  };
}
