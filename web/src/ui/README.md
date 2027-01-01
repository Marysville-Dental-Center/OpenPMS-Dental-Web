# ui

The shared parts. No patient words in here, and no requests. It imports from nothing else in `src`. To see them all: `npm run dev`, then `/dev/parts`.

| Part                                                                                                   | For                                                                                                             |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `Button`, `MenuButton`, `Menu`                                                                         | Everything one clicks. `needs` names a missing permission, `why` any other reason: the button stays and says it |
| `TextField`, `NoteField`, `ChoiceField`, `CheckField`, `DateField`, `MoneyField`; `Fields` around them | Typing. A fault stands at the field, after one has left it                                                      |
| `Panel` with `Section`, `Dialog`, `useAsk`                                                             | A short task beside the page; a question before something that can't be undone                                  |
| `Bar`, `Loading`, `Empty`, `Failed`                                                                    | What is going on                                                                                                |
| `useKeys`                                                                                              | The keys of a part. The list of keys (`?`) reads the same                                                       |
| `dates.ts`, `money.ts`, `colors.ts`                                                                    | Days, cents, text that can be read on a practice's colors                                                       |
| `tokens.css`                                                                                           | Every color and size, by purpose. Nothing else names a color by its number                                      |
| `testing.ts`                                                                                           | `expectNoAxeFaults`, in the test of every part and page                                                         |
