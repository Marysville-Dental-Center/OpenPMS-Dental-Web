# app

The frame around every page: addresses, session, search, the selected patient. It may import from `ui`, `api`, and the modules it opens. How it behaves:
[ui.md](../../../docs/ui.md).

| For a module                                    | What                                                                 |
| ----------------------------------------------- | -------------------------------------------------------------------- |
| `useApi(name, inputs)` in `data.ts`             | Reads from the API. What a colleague changes is read again by itself |
| `usePatient()`                                  | The selected patient's number, and `select`                          |
| `useSidePanel()`, `useUnsaved()` in `panel.tsx` | Opens a panel beside the page; asks before unsaved text is lost      |
| `troubleOf(error)` in `problems.ts`             | What to tell somebody when a request fails                           |
| `Link`                                          | A link to an address                                                 |

**A page is built:** put its place into `built` in `places.ts` and its route into `router.tsx`. Until then its address shows `NotBuilt`.

`pages.data.ts` and `old-names.data.ts` are written by `python3 tools/places.py` from the tables of the parity document; with `--check` it says whether they
are old.

## Working without the real web server

```sh
npm run pretend   # in one window: a made-up web server with made-up patients
npm run dev       # in another
npm run look      # by itself: every page in a browser at several widths; needs Chrome or Chromium
```
