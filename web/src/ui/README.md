# ui

The shared parts. No patient words in here, and no requests. It imports from nothing else in `src`. To see them all: `npm run dev`, then `/dev/parts`.

| Part                                                                                                   | For                                                                                                             |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `Button`, `MenuButton`, `Menu`                                                                         | Everything one clicks. `needs` names a missing permission, `why` any other reason: the button stays and says it |
| `TextField`, `NoteField`, `ChoiceField`, `CheckField`, `DateField`, `MoneyField`; `Fields` around them | Typing. A fault stands at the field, after one has left it                                                      |
| `Panel` with `Section`, `Dialog`, `useAsk`, `Hint`                                                     | A short task beside the page; a question before something that can't be undone                                  |
| `Bar`, `Loading`, `Empty`, `Failed`                                                                    | What is going on                                                                                                |
| `useKeys`                                                                                              | The keys of a part. The list of keys (`?`) reads the same                                                       |
| `dates.ts`, `money.ts`, `colors.ts`                                                                    | Days, cents, text that can be read on a practice's colors                                                       |
| `tokens.css`                                                                                           | Every color and size, by purpose. Nothing else names a color by its number                                      |
| `testing.ts`                                                                                           | `expectNoAxeFaults`, in the test of every part and page                                                         |

## The grid

`grid/Grid.tsx`, for every list. Give it rows, columns and the number of a row; it does the rest ([ui.md](../../../docs/ui.md#lists-and-tables)). With 5,000
rows: `/dev/grid`.

- `columns`, `rowKey`, `rowLook` and `note` must stay the same from one drawing to the next (outside the component, or `useMemo`), or all rows are drawn anew.
- `text` is what is shown, copied and measured; `sortBy` gives the date, cents or number behind it.
- `isSum` names the rows that are no records: a subtotal below its group, a total. They need a key of their own from `rowKey`.
- `hint` of a column is what has no room in the cell. It shows on resting, on a tap, and from the row's menu.
- `arrangement` and `onArrange` are for the app to keep for the person. The grid stores nothing.
