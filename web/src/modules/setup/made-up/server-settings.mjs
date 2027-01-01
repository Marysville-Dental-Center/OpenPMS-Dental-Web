// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up settings that the server keeps for its parts: those of the CRM.

const entry = (Part, name, Group, Order, Label, Type, Default, more = {}) => ({
  Key: `${Part}.${name}`,
  Part,
  Group,
  Order,
  Label,
  Kind: "Setting",
  Type,
  Default,
  Permission: "Setup",
  ...more,
});
const minutes = { Unit: "minutes", Minimum: 1, Maximum: 1440 };
const catalog = [
  entry("Comm", "Inbox.AmberAfter", "Follow-up inbox", 1, "Show a waiting contact amber after", "Integer", 20, minutes),
  entry("Comm", "Inbox.RedAfter", "Follow-up inbox", 2, "... and red (overdue) after", "Integer", 60, minutes),
  entry(
    "Comm",
    "ServiceAccounts",
    "People and sources",
    3,
    "Service accounts, never named as staff",
    "ReferenceList",
    [],
    {
      ReferenceKind: "User",
    },
  ),
  entry(
    "Comm",
    "LeadSources",
    "Lead sources, in the order offered",
    4,
    "Lead sources",
    "TextList",
    ["Search", "Friend or family"],
    {
      MaxLength: 50,
      MaxItems: 30,
    },
  ),
  entry("Comm", "Email.Layout", "Email", 5, "Patient email goes out in the practice's layout", "Boolean", true),
  entry("Comm", "Email.Website", "Email", 6, "Website in the layout's footer", "Text", "https://example.com", {
    MaxLength: 200,
  }),
  entry("Comm", "Texts.Retry", "Texts", 7, "After a failed read of texts, read again after", "Duration", "00:00:30"),
  entry("Comm", "Texts.Line", "Texts", 8, "Number that texts come from", "Text", undefined, {
    Kind: "Derived",
    Value: "(555) 555-0140",
    DerivedFrom: "Setup > Practice",
  }),
  entry("Comm", "Texts.Longest", "Texts", 9, "Longest text", "Integer", 1600, { Kind: "Constant", Value: 1600 }),
];

/** `others`: what other parts answer at the same address. */
export function makeServerSettings({ refuse, check, touch }, others) {
  const values = {};
  const ofPart = (Part) => catalog.filter((one) => one.Part === Part);
  const valuesOf = (Part) => ({
    Part,
    Values: Object.fromEntries(
      ofPart(Part)
        .filter(({ Kind }) => Kind === "Setting")
        .map(({ Key, Default }) => [Key, values[Key] ?? Default]),
    ),
  });
  const isOurs = (Part) => ofPart(Part).length > 0;
  return {
    "GET /api/v1/settings/catalog": (_user, { Part }) => ({ Items: Part ? ofPart(Part) : catalog, Next: null }),
    "GET /api/v1/settings/values": (...asked) =>
      isOurs(asked[1].Part) ? valuesOf(asked[1].Part) : others["GET /api/v1/settings/values"](...asked),
    "PUT /api/v1/settings/values": (...asked) => {
      const [, { Values }, , ifMatch, { Part } = {}] = asked;
      if (!isOurs(Part)) return others["PUT /api/v1/settings/values"](...asked);
      check("settings all", ifMatch);
      if (Values["Comm.Inbox.RedAfter"] === 5)
        throw refuse(422, "invalid_setting_value", "A value isn't right", {
          errors: [{ field: "Comm.Inbox.RedAfter", code: "range", message: "Later than amber." }],
        });
      Object.assign(values, Values);
      touch("settings all");
      return valuesOf(Part);
    },
  };
}
