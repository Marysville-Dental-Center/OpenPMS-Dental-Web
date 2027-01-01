# Code systems (`code-systems`)

**Address** `/lists/code-systems` · **size** M · **phase** 7 · [parity.md](../parity.md#lists)

The windows are `FormCodeSystemsImport` and, for looking at one system, `FormSnomeds`, `FormIcd10s`, `FormIcd9s`, `FormLoincs`, `FormRxNorms`, `FormCvxs`, `FormCpts`, `FormHcpcs` and `FormUcums`, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built but for the value sets, with its tests (`web/src/modules/setup/code-systems`).

| | Rule |
|---|---|
| The list | Each code system with its number of codes and its version. One without codes isn't loaded |
| Search | In one system, by words of the description or by the code. The server searches; the first 200 show |
| Import CPT codes | From the office's own file, which it licenses itself: the .zip as it came, or the file MEDU.txt. Only the codes and their descriptions are sent. The year is taken from the name of the file where it says it, and asked for otherwise |
| | A code that is new is added, one that is there gets the newer words, and none is deleted |

**Permission:** Setup, to import.

**Operations:** `countCodeSystemCodes`, `listCodeSystems`, `importCpts`, and the lists of each code system.

Where a code is chosen, as for a problem or a medication, the field searches by itself ([list-clinical.md](list-clinical.md)).

## What is missing

| What | Why |
|---|---|
| Importing the value sets of the quality measures | Three files of a release are read and compared with each other. In the Windows app for now |
| The other code systems | They are loaded into the database directly, as with the Windows app |
