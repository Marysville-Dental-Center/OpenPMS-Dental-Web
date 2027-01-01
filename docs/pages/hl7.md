# HL7 (`hl7`)

**Address** `/setup/hl7`, with `?view=messages`, `?Definition={HL7DefNum}` or `?BuiltIn={InternalType}` · **size** L · **phase** 7 · [parity.md](../parity.md#setup)

The windows are `FormHL7Defs`, `FormHL7DefEdit`, `FormHL7DefMessageEdit`, `FormHL7DefSegmentEdit`, `FormHL7DefFieldEdit`, `FormHL7Msgs` and `FormHL7MsgEdit`, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/hl7`). Against made-up answers only: no server lists its features yet.

**When it can be used.** With a server that exchanges the messages itself: `getCapabilities` lists the features `Hl7Interface` (every ordinary definition) and `Hl7MedLab` (that of a medical laboratory) on `/hl7msgs`. Without either of them the page shows what there is, and changes nothing.
With one of them the other kind can be written, and not turned on.

| Part | What it does |
|---|---|
| Definitions | The six that are built in, and the practice's own: description, how the messages travel, in, out, and whether it is on. **Copy** makes an own one of a built-in one, **Duplicate** one of an own one; both are made turned off, with the messages, and without a password. Below it the sending application, the name that the program's messages give as theirs |
| One definition | Its head, the way the messages travel, the marks between the parts of a message, what of a patient one may change here, and for outgoing messages three switches. Below it the messages, the segments of the chosen message and the fields of the chosen segment. All of it is saved together |
| Messages (`messages`) | What came and went, by days, state and patient, at first of today. A message opens with its text and a note, which can be changed |

**Permissions:** everybody may look at the definitions. Changing one, the sending application and the messages need Setup.

**Operations:** `listHL7Defs`, `getHL7DefWhole`, `saveHL7Def`, `deleteHL7Def`, `updateProgramSettings` (`Hl7SendingApplication`), `listHL7Msgs`, `getHL7Msg`, `setHL7MsgNote`, `getReferenceData`, and for the names of patients
`searchPatients`. The built-in definitions come from the web server ([HL7](../web-server.md#hl7)), as no operation has them.

## Rules

| Rule | Read in |
|---|---|
| A built-in definition is stored only while it is on, and only with its head. Turning it off loses what was changed in it: asked first. While it is off there is nothing to save | `FormHL7DefEdit.SaveThroughApi` |
| One ordinary definition is on at a time, and one of a laboratory beside it. The server refuses a second one (409 `other_enabled`) | `HL7Defs.IsExistingHL7Enabled` |
| While a definition is off, its head is only to be read, but for the note. The messages of an own one can be changed then too | `FormHL7DefEdit.SetControls` |
| One that is on says where its messages go: two folders; or a port and an IP address with a port; or the SFTP server, a user name and a password. Each mark is one character | `FormHL7DefEdit.ValidateData` |
| With an incoming SIU message, which makes appointments, the Appointments module is hidden | `FormHL7DefEdit.ValidateData` |
| What the chosen way doesn't use is emptied | `FormHL7DefEdit.butSave_Click` |
| "Change and add patients" is asked first: a patient added here is not in the other program | `FormHL7DefEdit.RadioAddPts_Click` |
| A laboratory's definition travels by SFTP only. Its messages and segments are fixed, and its fields are not | `FormHL7DefMessageEdit`, `FormHL7DefSegmentEdit` |
| The first segment of a message is MSH. In it, `separators^~\&` is field 1 and `messageType` field 8 | `HL7DefMessages.IsFirstSegmentHeader`, `HL7DefSegments.GetHeaderProblem` |
| A field is one of the program's list or a fixed text. One of the list has its own type | `FormHL7DefFieldEdit` |
| Messages, segments and fields stand in the order of their numbers | `HL7DefEdit.PutInOrder` |
| The sending application has 20 characters at most, and none of the marks of a message. Blank is "Open PMS" | `Hl7SendingApplication.GetProblem` |
| The password is never shown, only whether there is one. Left empty it stays; for another server it is typed again | `HL7DefEdit.Save` |

## Other than in the Windows app

- **How it goes** is new: for a definition that is on, whether the server reaches the other side, since when, and what is in the way, in the server's words.
- **Addresses** are new, for messages that come over TCP: from which IP addresses. Without one nobody may send any.
- **The server and the name of the HL7 service** aren't here: the service of the Windows app stops once the server exchanges the messages.
- There is no Browse for a folder: it is a folder that the server reaches, and the browser sees none of those.
- **Process Again and Send Again** of a message that failed, which the Windows app gets too, come when their operation (`retryHL7Msg`) is in the published specification.
- An own copy has no version of the built-in one in it (`InternalTypeVersion`), as the server doesn't ask the page for it.
