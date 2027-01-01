// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up fields of patients, where they show, and fields that are required.

export function makePatients({ lists, table, check, touch }) {
  Object.assign(lists, {
    PatFieldDefs: [
      ["School", "PickList", false],
      ["Hearing aid", "Checkbox", false],
      ["Pre-Approval Status", "CareCreditStatus", false],
      ["Old chart number", "Text", true],
    ].map(([FieldName, FieldType, IsHidden], at) => ({
      PatFieldDefNum: 6001 + at,
      FieldName,
      FieldType,
      ItemOrder: at,
      IsHidden,
    })),
    PatFieldPickItems: ["Sample School", "Example School", "Trial Academy"].map((Name, at) => ({
      PatFieldPickItemNum: 6051 + at,
      PatFieldDefNum: 6001,
      Name,
      Abbreviation: Name.charAt(0),
      IsHidden: false,
      ItemOrder: at,
    })),
    FieldDefLinks: [{ FieldDefLinkNum: 6081, FieldDefNum: 6002, FieldDefType: "Patient", FieldLocation: "Account" }],
    RequiredFields: [
      ["PatientInfo", "LastName"],
      ["PatientInfo", "MedicaidState"],
      ["InsPayEdit", "CheckDate"],
    ].map(([FieldType, FieldName], at) => ({ RequiredFieldNum: 6101 + at, FieldType, FieldName })),
    RequiredFieldConditions: [
      ["Birthdate", "GreaterThan", "18", "And"],
      ["Birthdate", "LessThan", "26", "And"],
      ["Gender", "NotEquals", "Unknown", "None"],
    ].map(([ConditionType, Operator, ConditionValue, ConditionRelationship], at) => ({
      RequiredFieldConditionNum: 6151 + at,
      RequiredFieldNum: 6102,
      ConditionType,
      Operator,
      ConditionValue,
      ConditionRelationship,
    })),
  });
  let next = 6200;
  const number = () => {
    next += 1;
    return next;
  };
  const whole = (key) => ({
    ...lists.PatFieldDefs.find(({ PatFieldDefNum }) => PatFieldDefNum === key),
    PickItems: lists.PatFieldPickItems.filter(({ PatFieldDefNum }) => PatFieldDefNum === key),
  });
  const fields = table("patfielddefs", "PatFieldDefs", "PatFieldDefNum");
  const kinds = [
    "AdmitDate",
    "Birthdate",
    "BillingType",
    "Clinic",
    "DateTimeDeceased",
    "DischargeDate",
    "Gender",
    "Language",
    "MedicaidID",
    "MedicaidState",
    "Position",
    "PatientStatus",
    "PrimaryProvider",
    "StudentStatus",
  ];
  const of = (key, kind) => (one) => one.RequiredFieldNum === key && one.ConditionType === kind;
  const conditions = Object.fromEntries(
    kinds.flatMap((kind) => [
      [
        `GET /api/v1/requiredfields/{}/Conditions/${kind}`,
        (_user, _given, key) => ({ Items: lists.RequiredFieldConditions.filter(of(key, kind)) }),
      ],
      [
        `PUT /api/v1/requiredfields/{}/Conditions/${kind}`,
        (_user, { Items }, key) => {
          const own = Items.map((one) => ({
            ConditionRelationship: "None",
            ...one,
            RequiredFieldConditionNum: number(),
            RequiredFieldNum: key,
            ConditionType: kind,
          }));
          lists.RequiredFieldConditions = [
            ...lists.RequiredFieldConditions.filter((one) => !of(key, kind)(one)),
            ...own,
          ];
          return { Items: own };
        },
      ],
    ]),
  );
  return {
    "DELETE /api/v1/patfielddefs/{}": fields["DELETE /api/v1/patfielddefs/{}"],
    "GET /api/v1/patfielddefs/{}/Whole": (_user, _given, key) => whole(key),
    "POST /api/v1/patfielddefs/Save": (_user, { PickItems, ...given }, _number, ifMatch) => {
      const key = given.PatFieldDefNum ?? number();
      if (given.PatFieldDefNum) check(`patfielddefs ${key}`, ifMatch);
      const old = lists.PatFieldDefs.find(({ PatFieldDefNum }) => PatFieldDefNum === key);
      const row = { ItemOrder: lists.PatFieldDefs.length, IsHidden: false, ...old, ...given, PatFieldDefNum: key };
      lists.PatFieldDefs = [...lists.PatFieldDefs.filter((one) => one !== old), row];
      lists.PatFieldPickItems = [
        ...lists.PatFieldPickItems.filter(({ PatFieldDefNum }) => PatFieldDefNum !== key),
        ...PickItems.map((one) => ({ PatFieldPickItemNum: number(), ...one, PatFieldDefNum: key })),
      ];
      touch(`patfielddefs ${key}`);
      return whole(key);
    },
    "POST /api/v1/patfielddefs/Reorder": (_user, { Items }) => {
      for (const { PatFieldDefNum, ItemOrder } of Items)
        lists.PatFieldDefs.find((one) => one.PatFieldDefNum === PatFieldDefNum).ItemOrder = ItemOrder;
    },
    "POST /api/v1/patfielddefs/{}/MergePickItems": (_user, given, key) => {
      const [into, from] = [given.PatFieldPickItemNumInto, given.PatFieldPickItemNumFrom].map((item) =>
        lists.PatFieldPickItems.find(({ PatFieldPickItemNum }) => PatFieldPickItemNum === item),
      );
      into.Name = `${into.Name}/${from.Name}`;
      lists.PatFieldPickItems = lists.PatFieldPickItems.filter((one) => one !== from);
      touch(`patfielddefs ${key}`);
      return whole(key);
    },
    "GET /api/v1/fielddeflinks/All": () => ({ Items: lists.FieldDefLinks }),
    "PUT /api/v1/fielddeflinks": (_user, { Items }, _number, ifMatch) => {
      check("fielddeflinks all", ifMatch);
      lists.FieldDefLinks = Items.map((one) => ({ FieldDefLinkNum: number(), ...one }));
      touch("fielddeflinks all");
      return { Items: lists.FieldDefLinks };
    },
    "POST /api/v1/requiredfields/Add": (_user, { FieldType, FieldNames }) => {
      lists.RequiredFields = [
        ...lists.RequiredFields,
        ...FieldNames.map((FieldName) => ({ RequiredFieldNum: number(), FieldType, FieldName })),
      ];
      return { Items: lists.RequiredFields };
    },
    "POST /api/v1/requiredfields/Remove": (_user, { RequiredFieldNums }) => {
      const stays = ({ RequiredFieldNum }) => !RequiredFieldNums.includes(RequiredFieldNum);
      lists.RequiredFields = lists.RequiredFields.filter(stays);
      lists.RequiredFieldConditions = lists.RequiredFieldConditions.filter(stays);
      return { Items: lists.RequiredFields };
    },
    ...conditions,
  };
}
