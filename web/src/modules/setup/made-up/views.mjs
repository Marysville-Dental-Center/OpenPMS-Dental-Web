// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up appointment views.

const view = (ApptViewNum, Description, ItemOrder, more = {}) => ({
  ApptViewNum,
  Description,
  ItemOrder,
  RowsPerIncr: 1,
  OnlyScheduledProvs: false,
  OnlySchedBeforeTime: "00:00:00",
  OnlySchedAfterTime: "00:00:00",
  StackBehavUR: "Horizontal",
  StackBehavLR: "Vertical",
  ClinicNum: null,
  ApptTimeScrollStart: "08:00:00",
  IsScrollStartDynamic: true,
  IsApptBubblesDisabled: false,
  WidthOpMinimum: 0,
  WaitingRmName: "FirstLastI",
  OnlyScheduledProvDays: false,
  ShowMirroredAppts: false,
  ...more,
});
const element = (ElementDesc, ElementColor, ElementAlignment = "Main") => ({
  ElementDesc,
  ElementColor,
  ElementAlignment,
});
const usual = [
  { OpNum: 1 },
  { OpNum: 4 },
  { ProvNum: 1 },
  element("PatientName", -0xe2a425),
  element("Procs", -0x1000000),
  element("Production", -0xe585bb),
  { ...element("", -0x1000000), ApptFieldDefNum: 61 },
  element("InsToSend[!]", -0x15f00, "UR"),
  element("VerifyIns[V]", -0x1000000, "UR"),
  element("Lab", -0xe585bb, "LR"),
];

export function makeViews({ lists, refuse, check, touch }) {
  const wholes = new Map();
  let next = 9500;
  /** Numbered as the database does it: the place of a row is its place within its area. */
  const stored = (key, items) => {
    const places = {};
    return items.map((item) => {
      const area = item.OpNum || item.ProvNum ? "none" : (item.ElementAlignment ?? "Main");
      places[area] = (places[area] ?? -1) + 1;
      next += 1;
      return { ...item, ApptViewItemNum: item.ApptViewItemNum ?? next, ApptViewNum: key, ElementOrder: places[area] };
    });
  };
  lists.ApptViews = [view(951, "Front desk", 0), view(952, "Hygiene", 1), view(953, "Evening", 2)];
  lists.PatFieldDefs = [{ PatFieldDefNum: 65, FieldName: "School", FieldType: "Text", ItemOrder: 0, IsHidden: false }];
  lists.FieldDefLinks = [
    { FieldDefLinkNum: 1, FieldDefNum: 62, FieldDefType: "Appointment", FieldLocation: "AppointmentEdit" },
  ];
  for (const { ApptViewNum } of lists.ApptViews) wholes.set(ApptViewNum, stored(ApptViewNum, usual));
  const rowOf = (key) => lists.ApptViews.find((one) => one.ApptViewNum === key);
  // The views of the made-up appointment book stand in the list too; what is in them is not known here.
  const wholeOf = (key) => ({
    ...(rowOf(key) ?? view(key, `View ${key}`, 0)),
    Items: wholes.get(key) ?? stored(key, usual),
  });
  const save = ({ ApptViewNum, Items, ...fields }) => {
    next += 1;
    const key = ApptViewNum ?? next;
    const row = rowOf(key);
    if (row) Object.assign(row, fields);
    else lists.ApptViews.push({ ...view(key, "", lists.ApptViews.length), ...fields });
    wholes.set(key, stored(key, Items));
    touch(`apptviews ${key}`);
    return wholeOf(key);
  };
  return {
    "GET /api/v1/apptviews/{}/Whole": (_user, _given, key) => wholeOf(key),
    "POST /api/v1/apptviews/Save": (_user, body, _number, ifMatch) => {
      if (body.ApptViewNum) check(`apptviews ${body.ApptViewNum}`, ifMatch);
      return save(body);
    },
    "POST /api/v1/apptviews/{}/Copy": (_user, { View }) => save(View),
    "POST /api/v1/apptviews/Reorder": (_user, { Items }) => {
      for (const { ApptViewNum, ItemOrder } of Items) {
        const row = rowOf(ApptViewNum);
        if (!row) throw refuse(404, "not_found", "There is no such view");
        row.ItemOrder = ItemOrder;
      }
    },
    "DELETE /api/v1/apptviews/{}": (_user, _given, key, ifMatch) => {
      check(`apptviews ${key}`, ifMatch);
      lists.ApptViews.splice(lists.ApptViews.indexOf(rowOf(key)), 1);
    },
  };
}
