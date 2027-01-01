# My settings (`me`)

**Address** `/me`, with `?part=` · **size** M · **seen in** phase 0, **complete in** phase 6 · [parity.md](../parity.md#shell)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/me`), but for what stands [at the end](#what-is-missing).

What each person may choose for themselves, in one place. In the Windows app it stands in four windows and two menus. Files in `WpfControlsOD/Frms/` and `OpenPmsDental/Forms/`.

## The parts

| Part | What it is | Read in |
|---|---|---|
| **Me** | User name, letters in the header, user groups, employee, provider, clinics, task inbox, to read. They are set in Setup, Security | New as a page |
| **Windows and pages** | How close things stand on this computer, the same setting as in the menu at the letters. The color of one's own procedures in the tooth chart. The message at logging off, which only the Windows app shows. After how many minutes one is logged off, to read | `FrmUserSetting` |
| **Keys** | The keys of every page | New |
| **E-mail** | One's own address and its state: whether it is signed in, whether it is downloaded and when. It opens in the panel `email-address` | `FormOpenDental`, `menuItemUserEmailAddress_Click` |
| **Tasks and popups** | Whether blocked popups still make a sound. Which lists pop up is in [Tasks](tasks.md) | `FormTaskOptions` |
| **Commlog** | What a commlog that stays open clears after each one. Where nobody has chosen, all three are on | `FrmCommItemUserPrefs` |
| **PIN for shared devices** | Whether one has a PIN and since when, and a new one | `FrmFrontDeskPin` |
| **This computer** | Leads to [This computer](this-computer.md) | |

## How it saves

Each switch is saved at once, with `setUserOdPrefs` and without a number of the user: then it is the caller's own. Two kinds say yes by being there: they are set with an empty text and taken away with `null`. The
commlog's are `1` or `0`. When the answer is lost, nothing is sent again, and the switch shows what is stored.

**The PIN** is made by the server. Somebody who has one is asked first, as the old one stops working at once. The new one stands on the page once, in large digits, until **I have memorized it** or until one leaves the
part. It is in no address, no browser storage and no log. When the answer is lost, only that very request can go again, so there is one new PIN and not two. Who leaves instead is told that there may be one that nobody has seen.

## Operations

`getAuthMe`, `getTaskList`, `setUserOdPrefs`, `listEmailAddresses`, `getFrontdeskPinMe`, `assignFrontdeskPinMe`.

## What is missing

| What | Why |
|---|---|
| One's own address without the permission `Setup` | The API wants that permission for every save of an address (Y1 in [parity.md](../parity.md#operations-that-are-missing)). Without it the address opens to read |
| User name and password for Oryx | The Windows app sends the password enciphered with the practice's key, which a page doesn't have (Y2) |
| The window kept out of pictures of the screen while the PIN shows | A browser can't do that |
| A signature for one's own mails | The signatures are the practice's, in Setup, Manage, E-mail |

**Tablet:** the parts stand above. **Phone:** the same.

## Related

[about.md](about.md) · [this-computer.md](this-computer.md) · [tasks.md](tasks.md)
