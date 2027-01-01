// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up ortho hardware with its favorites, and prescription templates with their alerts.

const argb = (hex) => Number.parseInt(hex, 16) - 0x1000000;

export function makeClinicLists({ lists, table, refuse, check, touch }) {
  Object.assign(lists, {
    OrthoHardwareSpecs: [
      ["Bracket", "Made-up bracket", "8492aa", false],
      ["Bracket", "Clear bracket", "dce4ef", false],
      ["Bracket", "Old bracket", "52607a", true],
      ["Wire", "Round wire 14", "1d5bdb", false],
      ["Elastic", "Green elastic", "1a7a45", false],
    ].map(([OrthoHardwareType, Description, color, IsHidden], at) => ({
      OrthoHardwareSpecNum: 6301 + at,
      OrthoHardwareType,
      Description,
      ItemColor: argb(color),
      IsHidden,
      ItemOrder: at % 3,
    })),
    OrthoRxs: [
      ["Upper front, clear", 6302, "6,7,8,9,10,11"],
      ["Wire, upper, first", 6304, "3-14"],
      ["Elastic, right", 6305, "6,27"],
    ].map(([Description, OrthoHardwareSpecNum, ToothRange], ItemOrder) => ({
      OrthoRxNum: 6351 + ItemOrder,
      Description,
      OrthoHardwareSpecNum,
      ToothRange,
      ItemOrder,
    })),
  });
  let next = 6500;
  const number = () => {
    next += 1;
    return next;
  };
  const template = (Drug, Sig, Disp, Refills, more = {}) => ({
    RxDefNum: number(),
    Drug,
    Sig,
    Disp,
    Refills,
    Notes: "",
    IsControlled: false,
    RxCui: 0,
    IsProcRequired: false,
    PatientInstruction: "",
    Alerts: [],
    ...more,
  });
  let templates = [
    template("Invented pain pill 1 mg", "1 tablet when it hurts, at most 3 a day", "12", "0", { Notes: "With food" }),
    template("Made-up antibiotic 5 mg", "1 capsule three times a day", "21", "0", {
      Alerts: [{ RxAlertNum: 6601, MedicationNum: 1, NotificationMsg: "Ask first.", IsHighSignificance: true }],
    }),
    template("Made-up antibiotic, liquid", "1 spoon three times a day", "100 ml", "0", { Notes: "For children" }),
    template("Example sleep aid", "1 tablet one hour before the visit", "1", "0", { IsControlled: true }),
  ];
  const withoutAlerts = ({ Alerts: _, ...one }) => one;
  const order = (list, key, numbers) => {
    numbers.forEach((one, at) => {
      lists[list].find((row) => row[key] === one).ItemOrder = at;
    });
    return { Items: lists[list] };
  };
  return {
    ...table("orthohardwarespecs", "OrthoHardwareSpecs", "OrthoHardwareSpecNum", { IsHidden: false }),
    ...table("orthorxs", "OrthoRxs", "OrthoRxNum"),
    "POST /api/v1/orthohardwarespecs/Reorder": (_user, { OrthoHardwareSpecNums }) =>
      order("OrthoHardwareSpecs", "OrthoHardwareSpecNum", OrthoHardwareSpecNums),
    "POST /api/v1/orthorxs/Reorder": (_user, { OrthoRxNums }) => order("OrthoRxs", "OrthoRxNum", OrthoRxNums),
    "GET /api/v1/rxdefs": () => ({ Items: templates.map(withoutAlerts), Next: null }),
    "GET /api/v1/rxdefs/{}/Whole": (_user, _given, key) =>
      templates.find(({ RxDefNum }) => RxDefNum === key) ?? refuse(404, "not_found", "It is no longer there."),
    "POST /api/v1/rxdefs/Save": (_user, given, _number, ifMatch) => {
      const key = given.RxDefNum ?? number();
      if (given.RxDefNum) check(`rxdefs ${key}`, ifMatch);
      const row = { ...given, RxDefNum: key, Alerts: given.Alerts.map((one) => ({ RxAlertNum: number(), ...one })) };
      templates = [...templates.filter(({ RxDefNum }) => RxDefNum !== key), row];
      touch(`rxdefs ${key}`);
      return row;
    },
    "DELETE /api/v1/rxdefs/{}": (_user, _given, key, ifMatch) => {
      check(`rxdefs ${key}`, ifMatch);
      templates = templates.filter(({ RxDefNum }) => RxDefNum !== key);
    },
    "POST /api/v1/rxdefs/Merge": (_user, { RxDefNumsFrom }) => {
      templates = templates.filter(({ RxDefNum }) => !RxDefNumsFrom.includes(RxDefNum));
    },
    "GET /api/v1/rxnorms": () => ({
      Items: [{ RxNormNum: 1, RxCui: "1000001", Description: "invented 1 MG" }],
      Next: null,
    }),
  };
}
