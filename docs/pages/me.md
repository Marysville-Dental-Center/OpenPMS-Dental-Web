# My settings (`me`)

**Address** `/me`, with `?part=` · **size** M · **seen in** phase 0, **complete in** phase 6 · [parity.md](../parity.md#shell)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/me`), but for what stands [at the end](#what-is-missing).

What each person may choose for themselves, in one place, and then on every computer. In the Windows app it stands in four windows and two menus. Files in `WpfControlsOD/Frms/` and `OpenPmsDental/Forms/`.

## The parts

In this order. It stands, with the words whose sense was turned, in one file (`web/src/modules/me/plan.ts`), as both apps are to have them alike.

| Part | What it is | Read in |
|---|---|---|
| **Me** | User name, letters in the header, user groups, employee, provider, clinics, task inbox, and which alerts one gets, to read. They are set in Setup, Security | New as a page |
| **Chart** | The color of one's own procedures in the tooth chart | `FrmUserSetting` |
| **Logging off** | "Ask me before I log off or close the program", which only the Windows app does. There it is "Close/Log off message is suppressed"; the stored row is the same, and the switch says the opposite. After how many minutes one is logged off, to read | `FrmUserSetting` |
| **E-mail** | One's own address and its state: whether it is signed in, whether it is downloaded and when. It opens in the panel `email-address` | `FormOpenDental`, `menuItemUserEmailAddress_Click` |
| **Tasks** | Whether tasks show collapsed at first; whether blocked popups still make a sound; from how many lists popups come. Which ones is in [Tasks](tasks.md) | `FormTaskOptions` |
| **Commlog** | What a commlog that stays open clears after each one. Where nobody has chosen, all three are on | `FrmCommItemUserPrefs` |
| **Dictation** | Press or hold, and what is shown first of a text. Both count in the Windows app: here one press starts and another one stops | `FrmDictationSetup` |
| **Shared devices** | Whether one has a PIN and since when, and a new one | `FrmFrontDeskPin` |
| **Keys** | The keys of every page | New |
| **This computer** | Leads to [This computer](this-computer.md), where also stands how close things are | |

## One's own e-mail address

It needs no permission as long as it is one's own alone. One that the practice sends from (the default, or the one for notices), or a clinic, is changed by whoever may open Setup; for the others it opens to read. While the
page can't tell, it opens to read too. The certificates for encrypted mail stay with Setup.

## How it saves

Each choice is saved at once, with `setUserOdPrefs` and without a number of the user: then it is the caller's own. Two kinds say something by being there: they are set with an empty text and taken away with `null`. The
others are `1` or `0`. Those of Dictation are kept among the program's settings (`updateUserProgramSetting`), with what stood there before. When the answer is lost, nothing is sent again, and the switch shows what is stored.

**The PIN** is made by the server. Somebody who has one is asked first, as the old one stops working at once. The new one stands on the page once, in large digits, until **I have memorized it** or until one leaves the
part. It is in no address, no browser storage and no log. When the answer is lost, only that very request can go again, so there is one new PIN and not two. Who leaves instead is told that there may be one that nobody has seen.

## Operations

`getAuthMe`, `getTaskList`, `listAlertSubs`, `listTaskSubscriptions`, `setUserOdPrefs`, `updateUserProgramSetting`, `listEmailAddresses`, `getFrontdeskPinMe`, `assignFrontdeskPinMe`.

## What is missing

| What | Why |
|---|---|
| User name and password for Oryx | The password for Oryx is set in the Windows app |
| The window kept out of pictures of the screen while the PIN shows | A browser can't do that |
| A signature for one's own mails | The signatures are the practice's, in Setup, Manage, E-mail |

**Tablet:** the parts stand above. **Phone:** the same.

## Related

[about.md](about.md) · [this-computer.md](this-computer.md) · [tasks.md](tasks.md)
