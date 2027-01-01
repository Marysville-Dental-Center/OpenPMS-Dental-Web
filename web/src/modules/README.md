# modules

One folder for each module: appointments, family, account and so on. A module imports from `app`, `ui` and `api`, never from another module.
`tools/check_imports.py` checks it.

- `<module>/pages/<place>.tsx`: a page. `<module>/panels/<place>.tsx`: a panel, which other modules may open too. The file is enough ([app](../app/README.md)).
- `<place>` is the name in the first column of `docs/inventory/judged-pages.tsv`.
- Tests stand beside them, in files that end in `.test.tsx`.
