# Contacts (`contacts`)

**Address** `/lists/contacts` · **size** S · **phase** 6 · [parity.md](../parity.md#lists)

Whom the practice calls that is no patient: repairs, supplies. The windows are `FormContacts` and `FormContactEdit`.

**Status.** 2027-01-01. Built. All categories are in one list, each under its heading, and it is searched by words or by the digits of a number.

| Rule | Read in |
|---|---|
| The last name is needed, and a category. Without any category in [Definitions](setup.md) nothing can be added | `FormContactEdit:85` |
| Contacts of a category that is hidden now show too. The window leaves them out | `FormContacts:25` |
| Delete is asked about | `FormContactEdit:50` |

**Operations:** `listContacts`, `getContact`, `createContact`, `updateContact`, `deleteContact`.

## What is missing

| What | Why |
|---|---|
| Calling a number from the list | With the softphone |
| More than 1000 contacts | The page says so, and shows the first ones |
