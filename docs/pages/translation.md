# Language translation (`translation`)

**Address** `/setup/translation?language={culture}&category={category}` · **size** M · **phase** 7 · [parity.md](../parity.md#setup)

The windows are `FormTranslationCat`, `FormTranslation` and `FormTranslationEdit`, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/translation`).

| | Rule |
|---|---|
| Language | Chosen on the page. At first the one into which most is translated |
| Words | One category at a time, typed in the list. Beside them: the same language of another country, and the comments |
| Left blank | A translation without a word and without a comment is deleted. The word is shown in English then |
| Delete | The word leaves the list, its translations stay. **Delete Unused** takes those of the category without a translation into the chosen language, whatever the country. The question names how many of them are translated into other languages, whose translations then show in no list |
| Export All | All translations into the language, as a file for a spreadsheet |

**Permission:** Setup. Without it one can read them.

**Operations:** `listLanguages`, `deleteLanguages`, `listLanguageForeigns`, `getLanguageForeign`, `createLanguageForeign`,
`updateLanguageForeign`, `deleteLanguageForeign`.

## Other than in the Windows app

- The language is chosen here and isn't that of the computer.
- The words of the Windows app's own windows show only when one asks for them, as the web app is in English.
- Export gives a table instead of database commands.
- The Windows app adds the words when it shows them first. The web app adds none.
