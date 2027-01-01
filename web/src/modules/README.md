# modules

One folder for each module: appointments, family, account and so on. A module imports from `app`, `ui` and `api`, never from another module.
`tools/check_imports.py` checks it.
