# api

Types made from the API specification, requests, live changes. It imports from nothing else in `src`.

A page that needs another operation adds its `operationId` to `operations.txt`, in order of the alphabet, and runs `python3 tools/api_types.py`. This makes `types.ts`,
`paths.ts`, `changed-by.ts`, `screens.ts`, `lists.ts` (the rows of each list of `getReferenceData`, and the events after which it is old) and the web server's own list. What is not on the list, the web server doesn't pass on.

The tables that grow with each operation (`paths.ts`, `changed-by.ts`, `screens.ts`) come beside the frame and not in it: `tables.ts`. `ask` waits for them, and a part of a
module is never there before them. In `app/` and `api/` nobody imports them directly, or they would be in the first load again.

What page and web server say to each other: `docs/web-server.md`.
