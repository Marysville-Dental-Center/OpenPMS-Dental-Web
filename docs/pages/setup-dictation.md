# Setup of dictation (`setup-dictation`)

**Address** `/setup/dictation?view={part}` · **size** L · **phase** 7 · [parity.md](../parity.md#setup)

The windows are `FrmDictationSetup`, `FrmDictationDeviceEdit`, `FrmDictationAssistantEdit` and `FrmDictationWordEdit`, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/dictation`).

| Part | What it does |
|---|---|
| Providers' Devices | Who wears which microphone and which buttons, and what each button does. Below it, who may review the dictations of which providers; each can always review their own |
| Practice (`practice`) | The [server's settings](setup-crm.md) for dictation and recording |
| Words (`words`) | Which code stands for which kind of work said at an exam, by the cases that the kind has: surfaces, front or back tooth, arch, primary teeth. Cases with the same code are one line. A code that is entered for another part of the mouth is refused. What was changed is saved together |
| Transcription Computer (`computer`) | Whether it is ready, what it runs on, and how many dictations wait |

**Permissions:** Security Admin for devices and reviewers, Setup for the words, and what the catalog names for the practice's settings.

**Operations:** `listSpeechDevices`, `setSpeechDevices`, `listSpeechReviewAssistants`, `setSpeechReviewAssistants`,
`getSettingsCatalog`, `getSettingValues`, `updateSettingValues`, `savePreferences`, `getSpeechTranscriber`, `getSpeechQueue`.

## Other than in the Windows app

- **This Computer** isn't here: the microphone, the key and the sounds of one computer belong to dictation in the Windows app.
- A device is added there as well, as the browser can't tell one device from another for good.
- Where no code is saved, the Windows app proposes one from the auto codes, the buttons and the descriptions. Here the line says None; the
  Windows app goes on to take its proposal when the word is said.
