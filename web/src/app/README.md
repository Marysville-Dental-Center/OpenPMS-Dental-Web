# app

The frame around every page: addresses, session, search, the selected patient. It may import from `ui`, `api`, and the modules it opens. How it behaves:
[ui.md](../../../docs/ui.md).

| For a module                                             | What                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useApi(name, inputs)` in `data.ts`                      | Reads from the API. What a colleague changes is read again by itself. The main read of a patient's page says `opens: PatNum`, so that the audit trail has each opening                                                                                                                   |
| `useSaveAsking()` in `questions.ts`                      | For a save at which the API may ask something (`409 question`): asks it in a dialog and sends again with the answer. `isCancelled(error)`: the person said no, nothing is to be reported                                                                                                 |
| `useSave(name)` in `saving.ts`                           | Saves with the version that was read, a key against saving twice, and the screen as it is afterwards. It doesn't throw                                                                                                                                                                   |
| `useLists("Defs", "Providers")` in `lists.ts`            | The practice's lists and preferences; with `defsOf`, `prefOf`                                                                                                                                                                                                                            |
| `useRights()` in `rights.ts`                             | `<Button {...missing("PaymentEdit", { day })}>` says what is missing. The API decides all the same                                                                                                                                                                                       |
| `useToday()` in `ui/dates.ts`, `useNow()` in `clock.tsx` | The day and the time in the practice, not those of the computer                                                                                                                                                                                                                          |
| `usePatient()`                                           | The selected patient's number, and `select`; `select(null)` for nobody                                                                                                                                                                                                                   |
| `useSidePanel()`, `useUnsaved()` in `panel.tsx`          | Opens a panel beside the page; asks before unsaved text is lost                                                                                                                                                                                                                          |
| `useSigner()` in `Signer.tsx`                            | **Change User** at a signature: a small sign-in of a second person for one save. Give `signer` to `signers` of the save, and call `used()` when it is done                                                                                                                               |
| `AutoNotePanel` in `AutoNote.tsx`                        | **Auto Note** at any field of a note: a panel in which one picks an auto note and answers its prompts. `onInsert` gets the words, `insertAt` puts them where the cursor was. With `text` it goes through the open prompts of a note (**Edit Auto Note**; `hasPrompts`). It saves nothing |
| `InHand` in `InHand.tsx`                                 | **Hand to patient** and **Give back**: the browser shows only what is in it, in every tab, until somebody of the staff signs in. Set `isDone` when the patient has done all: the session ends with it                                                                                    |
| `PatientField` in `PatientField.tsx`                     | A field for one patient, found as in Select Patient, the recent ones first. It selects nobody for the other pages                                                                                                                                                                        |
| `useFile(name, inputs)` in `files.ts`                    | Reads a file to show: `PdfViewer` takes it. It stays in no memory                                                                                                                                                                                                                        |
| `useOpenPanel()` in `panels.tsx`                         | Opens a panel that another module has, by the name of its place. With `comesBack` the one before opens again afterwards                                                                                                                                                                  |
| `useTell()` in `notice.tsx`                              | Says for ten seconds what was done, with **Undo** where there is a way back                                                                                                                                                                                                              |
| `useAddress()` in `address.ts`                           | What the page keeps in its address: a day, a view, a filter. Numbers and days only                                                                                                                                                                                                       |
| `troubleOf(error)` in `problems.ts`                      | What to tell somebody when a request fails                                                                                                                                                                                                                                               |
| `Link`                                                   | A link to an address                                                                                                                                                                                                                                                                     |

**A page is built:** put it at `modules/<module>/pages/<place>.tsx`, with the place's name from the parity document and the component as the default export.
Nothing changes here: its address, the menus and the search find it. It gets `PageProps` (`built.ts`). Until then its address shows `NotBuilt`.

**A panel is built:** the same at `modules/<module>/panels/<place>.tsx`, with `PanelProps<"<place>">` (`panels.tsx`). Any module opens it with
`openPanel("<place>", { ... })`.

`pages.data.ts` and `old-names.data.ts` are written by `python3 tools/places.py` from the tables of the parity document; with `--check` it says whether they
are old. `permissions.data.ts` is written by `python3 tools/permissions.py` from the Windows app.

## Working without the real web server

```sh
npm run pretend   # in one window: a made-up web server with made-up patients
npm run dev       # in another
npm run look      # by itself: every page in a browser at several widths; needs Chrome or Chromium
```
