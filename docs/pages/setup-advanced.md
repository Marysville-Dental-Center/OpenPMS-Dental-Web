# Advanced setup (`setup-advanced`)

**Address** `/setup/advanced/{page}` · **size** L · **phase** 7 · [parity.md](../parity.md#setup)

The windows are those of Setup > Advanced Setup, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/advanced`). Computers, HL7 and dental schools are places of their own.

| Page | Window | What it does |
|---|---|---|
| Show Features (`show-features`) | `FormShowFeatures` | What the practice doesn't use is switched off. Turning clinics on or off, and EHR on, is asked first. What was changed is saved together |
| Scheduled Processes (`scheduled-processes`) | `FormScheduledProcesses`, `FormScheduledProcessesEdit` | At which time of the day the server does its daily work, in the practice's time; the same work not twice at one time. Who may see the jobs of Workflow also sees when each ran last, how it went, and that Workflow has no such job. Below it what the check of insurance does with the answers; what this server doesn't offer can't be changed |
| SSH Host Keys (`ssh-host-keys`) | `FormSshHostKeys` | The key by which each server is known. A changed one is refused; accepting it shows the old and the new one, and takes only the one that was shown |
| HIE (`hie`) | `FormHieSetup` | By clinic: on or off, the folder, the time, all patients or those with Medicaid. A clinic without its own begins as the practice's. Before it is saved the server tries the folder; when it can't write there, that is asked. Who may see the jobs of Workflow also sees when each clinic's ran last and how it went |
| Data Paths (`data-paths`) | `FormPath` | Where images are kept and whether the server reaches it, to look at only; and the folders of the Windows app |

**Permissions:** Show Features for its page, and Security Admin for clinics; Security Admin for host keys; Setup for the rest. Without
them one can read the pages.

**Operations:** `savePreferences`, `listScheduledProcesses`, `getScheduledProcess`, `createScheduledProcess`, `updateScheduledProcess`,
`deleteScheduledProcess`, `listWorkflowJobs`, `getCapabilities`, `listSshHostKeys`, `getSshHostKey`, `acceptSshHostKey`,
`deleteSshHostKey`, `getAllHieClinics`, `replaceHieClinics`, `checkHieExportFolder`, `getDocumentStore`.

## Other than in the Windows app

Where images are kept isn't changed here: the path, a path for one computer, and the sign-in of an SFTP server stay in the Windows app. So does the folder for crash reports: it is for those of the Windows app, which looks itself whether its computers can write there.
