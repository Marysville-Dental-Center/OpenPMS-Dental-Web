// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up words with what they are in other languages.

const words = {
  Statements: ["Balance", "Your next visit", "Estimated insurance"],
  sheetDefs: ["Signature"],
  FormMadeUp: ["Made-up window"],
};

export function makeTranslation({ lists, table }) {
  lists.Languages = Object.entries(words)
    .flatMap(([ClassType, all]) => all.map((English) => ({ ClassType, English, IsObsolete: false })))
    .map((one, at) => ({ LanguageNum: 8101 + at, ...one }));
  lists.LanguageForeigns = [
    ["Statements", "Balance", "es-US", "Saldo", "Short"],
    ["Statements", "Balance", "es-MX", "Saldo total", ""],
    ["sheetDefs", "Signature", "es-US", "Firma", ""],
  ].map(([ClassType, English, Culture, Translation, Comments], at) => ({
    LanguageForeignNum: 8201 + at,
    ClassType,
    English,
    Culture,
    Translation,
    Comments,
  }));
  return {
    "GET /api/v1/languages": () => ({ Items: [...lists.Languages], Next: null }),
    "POST /api/v1/languages/Delete": (_user, { Items }) => {
      lists.Languages = lists.Languages.filter(
        (one) => !Items.some(({ ClassType, English }) => one.ClassType === ClassType && one.English === English),
      );
    },
    ...table("languageforeigns", "LanguageForeigns", "LanguageForeignNum"),
    "GET /api/v1/languageforeigns": () => ({ Items: [...lists.LanguageForeigns], Next: null }),
  };
}
