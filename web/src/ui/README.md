# ui

The shared parts. No patient words in here, and no requests. It imports from nothing else in `src`. To see them all: `npm run dev`, then `/dev/parts`.

| Part                                                                                                                                                                                                          | For                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`, `MenuButton`, `SplitButton`, `Menu`                                                                                                                                                                 | Everything one clicks. `needs` names a missing permission, `why` any other reason: the button stays and says it. An entry of a menu may have `entries` of its own |
| `TextField`, `NoteField`, `ChoiceField`, `CheckField`, `DateField`, `MoneyField`, `TimeField`, `DateTimeField`, `PickField`, `PickManyField`, `ColorField`, `SwitchField`, `RadioField`; `Fields` around them | Typing. A fault stands at the field, after one has left it                                                                                                        |
| `PageHead`, `Card`, `Facts` in `Card.tsx`                                                                                                                                                                     | What a page is made of: its title row, one card for each subject, small names with their values                                                                   |
| `Segments`                                                                                                                                                                                                    | One of a few side by side: a plan, a view, a filter. With more than five it is a menu by itself                                                                   |
| `Mark`, `Status`, `Tile`, `Face`, `Meter` in `Mark.tsx`                                                                                                                                                       | A word on a light ground; a status: a dot, also in the practice's color, and its word; an icon on light blue; a person's letters; how much is used                |
| `Tabs`                                                                                                                                                                                                        | The parts of one record, as links                                                                                                                                 |
| `Rows` with `ActivityRow`, `TickRow`, `LinkRow`                                                                                                                                                               | Short lists of two lines each within a card: what happened, what is to do                                                                                         |
| `Panel` with `Section`, `Dialog`, `useAsk`, `useChoose` (more than two answers), `Hint`                                                                                                                       | A short task beside the page; a question before something that can't be undone                                                                                    |
| `Bar`, `Loading`, `Empty`, `Failed`; in a card `Locked`, `Nothing`, `Unread`                                                                                                                                  | What is going on                                                                                                                                                  |
| `SignatureBox`                                                                                                                                                                                                | Signing with a finger, a pen or the mouse. `signatureOf(strokes)` is what the API takes. What is drawn is in the memory of the page only, until it is saved       |
| `PdfViewer`                                                                                                                                                                                                   | A PDF that the page has read, in the browser's own viewer: two sizes, and **Print** and **Save a copy** for who may                                               |
| `useKeys`                                                                                                                                                                                                     | The keys of a part. The list of keys (`?`) reads the same                                                                                                         |
| `dates.ts`, `money.ts`, `colors.ts`                                                                                                                                                                           | Days, cents, letters that can be read: `textOn` a practice's color, `readableInk` in it, `tintOf` for a light ground made from it                                 |
| `tokens.css`                                                                                                                                                                                                  | Every color and size, by purpose. Nothing else names a color by its number                                                                                        |
| `testing.ts`                                                                                                                                                                                                  | `expectNoAxeFaults`, in the test of every part and page                                                                                                           |

## The grid

`grid/Grid.tsx`, for every list. Give it rows, columns and the number of a row; it does the rest ([ui.md](../../../docs/ui.md#lists-and-tables)). With 5,000
rows: `/dev/grid`.

- `columns`, `rowKey`, `rowLook` and `note` must stay the same from one drawing to the next (outside the component, or `useMemo`), or all rows are drawn anew.
- `text` is what is shown, copied and measured; `sortBy` gives the date, cents or number behind it.
- `isSum` names the rows that are no records: a subtotal below its group, a total. They need a key of their own from `rowKey`.
- `heading` names the rows that are the heading of a group: one text over the whole width.
- `hint` of a column is what has no room in the cell. It shows on resting, on a tap, and from the row's menu.
- `menu` is for the right click and for the button **...** that a row shows; `actions` for several marked rows, in a bar at the foot.
- Rows are 44 pixels high, or 32 in compact. A long list begins with the small ones (`startsCompact`); each person can change it at a column's head.
- `details` gives a row more below it: an arrow in the first column, and the right and left arrow keys, open and close it.
- `strip` of `rowLook` is a color of the practice at the row's left edge. In a `Card` with `isFlush` the grid has no line and corners of its own.
- `keepsOrder` for a list whose order says something (a ledger): its heads don't sort. `startsAtEnd` opens it scrolled to its end.
- `handle` has `scrollTo(key)`, `toEnd()` and `focus()`. What one reads stays where it is when rows come above it.
- `onSelect` also says whether Ctrl was held (`{ withControl }`), for two lists that share one selection.
- `isFixed` lets the first column stand still while the others are scrolled sideways.
- `arrangement` and `onArrange` are for the app to keep for the person. The grid stores nothing.

## What can't be read

A field for a day, a time or an amount gives `null` for 13/45 or 1x, as for an empty one. In many forms empty means something else: from the beginning, no limit, everybody. So:

- **Nothing is saved, run, charged, sent or printed by it.** Each such field says by itself that it can't be read (`useWrongField` in `wrong.tsx`). Save of a `Panel`, `useForm` and `useSave` refuse as long as
  one of the page, or of the panel, is wrong: they say which one and put the cursor there. A form has to do nothing for it. What names only a record (Delete, Stop) goes out all the same, and
  `useSave(name, { isAside: true })` is for what saves by itself beside the fields, as a note.
- **A list or a report that goes by it** keeps the value from before: `onChange={ifRead(setDay)}`. `python3 tools/check_fields.py` finds each handler that throws the fault away.
- **Before a question or a search by a button** ask first: `const wrong = useWrongFields().refuse()`; what it gives is to be said.
- A new field that reads what is typed calls `useWrongField` itself. A plain `TextField` whose text a page reads doesn't: there the page checks.
