# Office messages (`messages`)

**Address** none: a panel over every page, and two cards on [Manage](manage.md) · **size** M · **phase** 6 · [parity.md](../parity.md#manage)

Short messages and lights between the computers of the office. In the Windows app the group Messaging of the Manage module (`ControlManage`) and the lights at the left edge of
the main window (`LightSignalGrid`, `FormOpenDental.FillSignalButtons`).

Read from the Windows app at 87620d5e0 (release 1.0.4).

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/messages`, but for what stands under [What is missing](#what-is-missing).

## What it shows

| What | Rule | Code |
|---|---|---|
| The lights | The buttons of this computer in their places: its own before those for all, by the name that the web server gives the computer. One is on while a message that lights its row isn't acknowledged; the last one gives it the color, which the practice has chosen. New: since when | `messages.ts`, `Lights.tsx` |
| The history | What isn't acknowledged, from any day. With **Include Acknowledged** also what was acknowledged in the last days; 1 is today. The newest first; the Windows app has it last | `History.tsx` |
| To User | Only what is for one of the names. A message for nobody shows always | `messages.ts` |
| The text | What was typed, the extra and the message: "Ines is here. Urgent. Pt Ready" | `messages.ts` |

What a colleague sends or acknowledges shows by itself.

## What staff do

| To do | Rule |
|---|---|
| Send | To, From and Extras can be chosen, and none of them is needed. A click on a message that stands ready sends it at once, with what was typed; **Send Message** sends only what was typed, which mustn't be empty. Then all is taken back. What couldn't be sent stays |
| Ack | On each message that is open. New: **Ack all**, in place of marking several |
| A light that is on | A click acknowledges everything that lit it, but nothing that came since the messages were read |
| A light that is off | A click sends the button's own message. One without a message only lights up |
| The sound | What the practice has recorded for the elements of a message is played when it comes, in one tab of the browser, and not for an acknowledgment. A browser plays nothing before somebody has clicked in the page |

Everybody may send and acknowledge; there is no permission for it.

## Operations

| For | Operation |
|---|---|
| The lights and the history | `listSigMessages`; buttons and elements from `getReferenceData` |
| Send | `createSigMessage` |
| Ack | `ackSigMessages`, `ackSigMessageButton` |
| The sound of one that comes | `getSigMessage` |

## What is missing

| What | Why |
|---|---|
| The way from the header, with a mark while a light is on | The header's bell gets a second tab. Until then the cards on Manage |
| The nine fields in the icon of the program | A browser has no icon of its own in the taskbar |
| Setting up buttons, elements and sounds | In Setup > Manage > Messaging |
