// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up rule sets for booking online.

const rule = (RuleNum, Name, more = {}) => ({
  RuleNum,
  Name,
  IsEnabled: true,
  ClinicNum: null,
  Audiences: ["ExistingPatient", "NewPatient", "Link", "Staff"],
  OperatoryNums: [1],
  BusyOperatoryNums: null,
  BlockingBlockoutTypes: null,
  VisitTypes: [{ AppointmentTypeNum: 1, Label: "A check", Audiences: ["ExistingPatient"], Mode: "Book" }],
  Days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((Day) => ({
    Day,
    Open: "08:00",
    Close: "17:00",
    Breaks: [{ Start: "12:00", End: "13:00" }],
  })),
  SlotStep: "00:30:00",
  LeadTime: "01:00:00",
  MaxDaysAhead: 90,
  MaxFutureAppointments: 2,
  Requests: { Length: "01:00:00", MaxPreferredTimes: 4, RecallHoldDays: 30, ReasonTypes: [] },
  Releases: { Presets: [{ ProvNum: 1 }], AutoRules: [] },
  ...more,
});

export function makeScheduling({ refuse, check, touch }) {
  let rules = [
    rule(6401, "Made-up street, everyone"),
    rule(6402, "Saturday opening", {
      IsEnabled: false,
      Audiences: ["ExistingPatient"],
      Days: [{ Day: "Saturday", Open: "09:00", Close: "12:00" }],
    }),
  ];
  let next = 6410;
  const find = (number) =>
    rules.find(({ RuleNum }) => RuleNum === number) ?? refuse(404, "not_found", "It is no longer there.");
  return {
    "GET /api/v1/scheduling/rules": () => ({ Items: rules }),
    "GET /api/v1/scheduling/rules/{}": (_user, _given, number) => find(number),
    "POST /api/v1/scheduling/rules": (_user, given) => {
      next += 1;
      const made = { ...given, RuleNum: next };
      rules = [...rules, made];
      return made;
    },
    "PUT /api/v1/scheduling/rules/{}": (_user, given, number, ifMatch) => {
      check(`rules ${number}`, ifMatch);
      const changed = { ...find(number), ...given };
      rules = rules.map((one) => (one.RuleNum === number ? changed : one));
      touch(`rules ${number}`);
      return changed;
    },
    "DELETE /api/v1/scheduling/rules/{}": (_user, _given, number) => {
      rules = rules.filter(({ RuleNum }) => RuleNum !== number);
    },
  };
}
