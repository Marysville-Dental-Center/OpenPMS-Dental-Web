# Kiosk (`kiosk`)

**Address** `/kiosk` · **size** M · **phase** 7 · [parity.md](../parity.md#manage)

Screens at which patients fill their forms, and who is on each. The windows are `FormTerminalManager` and `FormTerminal`.

Read from the Windows app at 87620d5e0 (release 1.0.4).

**Status.** 2027-01-01. The manager is built, with tests, in `web/src/modules/manage/kiosk`. The patient's screen isn't, see [What is missing](#what-is-missing).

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

## What is missing

| What | Why |
|---|---|
| Start a kiosk on this computer, and the patient's screen | A browser in a patient's hands may do one save, and hears no changes ([web-server.md](../web-server.md#in-a-patients-hands)). A kiosk waits for the next patient, for hours, and saves each form. The web server has to learn that first. Until then a kiosk is started in the program, and this page shows and fills it |
