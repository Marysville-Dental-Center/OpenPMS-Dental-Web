// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up auto notes with their prompts, and quick paste notes.

const note = (AutoNoteNum, AutoNoteName, MainText, Category, ProcCodes = "") => ({
  AutoNoteNum,
  AutoNoteName,
  MainText,
  Category,
  ProcCodes,
});
const control = (AutoNoteControlNum, Descript, ControlType, ControlLabel, ControlOptions) => ({
  AutoNoteControlNum,
  Descript,
  ControlType,
  ControlLabel,
  ControlOptions,
});

export function makeNotes({ lists, refuse, check, touch, table }) {
  lists.AutoNotes = [
    note(
      6601,
      "Made-up filling",
      'Filled tooth [Prompt:"Sample tooth"].\r\nShade [Prompt:"Sample shade"]. [Prompt:"Sample end"]',
      3301,
      "EX001",
    ),
    note(6602, "Made-up large filling", "Numb for long.", 3302),
    note(6603, "Made-up visit", "Nothing to note.", null),
  ];
  lists.AutoNoteControls = [
    control(6701, "Sample tooth", "Text", "Which tooth?", "3"),
    control(6702, "Sample shade", "OneResponse", "Which shade?", "A1\r\nA2\r\nAnother : {Made-up visit}"),
    control(6703, "Sample end", "MultiResponse", "How did it end?", "Bite checked\r\nPolished\r\nPatient pleased"),
  ];
  lists.SheetFieldDefs = [];
  let quick = [
    {
      QuickPasteCatNum: 6801,
      Description: "Front desk",
      DefaultForTypes: "2,3",
      Notes: [
        { QuickPasteNoteNum: 6901, Abbreviation: "nc", Note: "No changes in health since the last visit." },
        { QuickPasteNoteNum: 6902, Abbreviation: "cb", Note: "Asked to be\r\ncalled back." },
      ],
    },
    { QuickPasteCatNum: 6802, Description: "Hygiene", DefaultForTypes: "", Notes: [] },
  ];
  Object.defineProperties(lists, {
    QuickPasteCats: {
      enumerable: true,
      get: () => quick.map(({ Notes: _, ...one }, ItemOrder) => ({ ...one, ItemOrder })),
    },
    QuickPasteNotes: {
      enumerable: true,
      get: () =>
        quick.flatMap(({ QuickPasteCatNum, Notes }) =>
          Notes.map((one, ItemOrder) => ({ ...one, QuickPasteCatNum, ItemOrder })),
        ),
    },
  });
  let next = 7000;
  const key = (given) => {
    next += 1;
    return given ?? next;
  };
  return {
    ...table("autonotes", "AutoNotes", "AutoNoteNum", { Category: null, ProcCodes: "" }),
    ...table("autonotecontrols", "AutoNoteControls", "AutoNoteControlNum"),
    "POST /api/v1/autonotes/Import": (_user, { AutoNotes, AutoNoteControls }) => {
      for (const one of AutoNotes) lists.AutoNotes.push(note(key(), one.AutoNoteName, one.MainText, null));
      const fresh = AutoNoteControls.filter(
        ({ Descript }) => !lists.AutoNoteControls.some((one) => one.Descript === Descript),
      );
      for (const one of fresh) lists.AutoNoteControls.push({ ...one, AutoNoteControlNum: key() });
      return { AutoNotes: AutoNotes.length, AutoNoteControls: fresh.length };
    },
    "POST /api/v1/audit/trail/Lines": () => undefined,
    "GET /api/v1/quickpastecats/All": () => ({ Items: structuredClone(quick) }),
    "PUT /api/v1/quickpastecats": (_user, { Items }, _number, ifMatch, query) => {
      check("quickpastecats all", ifMatch);
      const abbreviations = Items.flatMap(({ Notes }) => Notes.map((one) => one.Abbreviation)).filter(Boolean);
      const isTwice = new Set(abbreviations).size < abbreviations.length;
      if (isTwice && !String(query?.Confirm ?? "").includes("abbreviation_in_use"))
        throw refuse(409, "confirm_required", "In use", { Reason: "abbreviation_in_use" });
      quick = Items.map(({ QuickPasteCatNum, Notes, ...one }) => ({
        ...one,
        QuickPasteCatNum: key(QuickPasteCatNum),
        Notes: Notes.map(({ QuickPasteNoteNum, ...each }) => ({ ...each, QuickPasteNoteNum: key(QuickPasteNoteNum) })),
      }));
      touch("quickpastecats all");
      return { Items: structuredClone(quick) };
    },
  };
}
