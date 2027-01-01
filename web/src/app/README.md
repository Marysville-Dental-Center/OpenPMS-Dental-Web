# app

The frame around every page: addresses, session, search, the selected patient. It may import from `ui`, `api`, and the modules it opens. How it behaves:
[ui.md](../../../docs/ui.md).

| For a module                                    | What                                                                                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `useApi(name, inputs)` in `data.ts`             | Reads from the API. What a colleague changes is read again by itself                                                    |
| `usePatient()`                                  | The selected patient's number, and `select`                                                                             |
| `useSidePanel()`, `useUnsaved()` in `panel.tsx` | Opens a panel beside the page; asks before unsaved text is lost                                                         |
| `useOpenPanel()` in `panels.tsx`                | Opens a panel that another module has, by the name of its place. With `comesBack` the one before opens again afterwards |
| `troubleOf(error)` in `problems.ts`             | What to tell somebody when a request fails                                                                              |
| `Link`                                          | A link to an address                                                                                                    |

**A page is built:** put it at `modules/<module>/pages/<place>.tsx`, with the place's name from the parity document and the component as the default export.
Nothing changes here: its address, the menus and the search find it. It gets `PageProps` (`built.ts`). Until then its address shows `NotBuilt`.

**A panel is built:** the same at `modules/<module>/panels/<place>.tsx`, with `PanelProps<"<place>">` (`panels.tsx`). Any module opens it with
`openPanel("<place>", { ... })`.

`pages.data.ts` and `old-names.data.ts` are written by `python3 tools/places.py` from the tables of the parity document; with `--check` it says whether they
are old.

## Working without the real web server

```sh
npm run pretend   # in one window: a made-up web server with made-up patients
npm run dev       # in another
npm run look      # by itself: every page in a browser at several widths; needs Chrome or Chromium
```
