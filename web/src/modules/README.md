# modules

One folder for each module: appointments, family, account and so on. A module imports from `app`, `ui` and `api`, never from another module.
`tools/check_imports.py` checks it.

- `<module>/pages/<place>.tsx`: a page. `<module>/panels/<place>.tsx`: a panel, which other modules may open too. The file is enough ([app](../app/README.md)).
- `<place>` is the name in the first column of `docs/inventory/judged-pages.tsv`.
- `<module>/made-up/answers.mjs`: what the made-up web server (`npm run pretend`) answers for it: rights, lists, routes; and the addresses that
  `npm run look` opens. Both find the file by themselves; `dev/world.mjs` says what may stand in it. The people are those of `dev/people.mjs`.
  A part of a module may have its own: `<module>/<part>/made-up/answers.mjs`.
- Tests stand beside them, in files that end in `.test.tsx`.
