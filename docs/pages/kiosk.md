# Kiosk (`kiosk`)

**Address** `/kiosk` · **size** M · **phase** 7 · [parity.md](../parity.md#manage)

Screens at which patients fill their forms, and who is on each. The window is `FormTerminalManager`.

Read from the Windows app at 87620d5e0 (release 1.0.4).

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/kiosk`.

| What | Rule | Code |
|---|---|---|
| Active Kiosks | By computer, with the patient on each and their forms. A kiosk whose session is over is marked | `KioskPage.tsx` |
| Patient to Load to Device | The patient who is selected in the header, or another one who is chosen here. The forms that wait for them, in their order | `KioskPage.tsx` |
| Add or Remove Forms | Leads to the patient's [forms](patient-forms.md) | `KioskPage.tsx` |
| Load | Only with a form that waits. Where somebody else was put there meanwhile, the API refuses and the page says so | `KioskPage.tsx` |
| Clear | After a question, and only the patient who was on it when it was asked | `KioskPage.tsx` |
| Delete | Under "…", after a question, for everybody. The program had it only where the window was opened from Setup; the API asks for no permission | `KioskPage.tsx` |
| Password | With `Setup`. It is never read, so a blank field keeps it and **Clear** takes it away, after a question | `KioskPage.tsx` |

The column Device State is gone: it said the same for every kiosk.

**Operations:** `listFrontdeskKiosks`, `loadFrontdeskKiosk`, `clearFrontdeskKiosk`, `closeFrontdeskKiosk`, `getPatientKioskForms`, `savePreferences`.

**The screen for the patient isn't part of the web app.** Patients get an app of their own, in which they fill the forms. This page shows its kiosks beside those of the Windows app, as the API
has both in one list, and loads and clears them.
