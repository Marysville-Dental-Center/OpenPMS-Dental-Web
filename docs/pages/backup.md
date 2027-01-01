# Backup (`backup`)

**Address** `/tools/backup` · **size** S · **phase** 6 · [parity.md](../parity.md#tools)

When the server was last backed up, asking for a backup, and removing old data. The window is `FormBackup`.

**Status.** 2027-01-01. Built, but for what stands at the end.

| What | Rule |
|---|---|
| Who may | `Backup` |
| The first line | Whether the backups are as they should be, and if not, to tell whoever looks after the server |
| What is known | The last good one, the last run and why it failed, what is backed up, how often, the last copy outside the building, the last one that was restored for a trial |
| **Back Up Now** | Asks the server for one, where it takes requests. Refresh shows how it went |
| **Remove Old Data** | The Audit Trail's entries (also needs `SecurityAdmin`), e-mails, the history of tasks, up to and with a day. At first the day that the practice has stored, or three years ago. Before it stands when the last good backup was, and that what has no date goes too. Where the first can't be removed it ends, and says what was not removed |
| The entries of the last 12 months | Always stay; the server sees to it |
| Many entries | The server removes some at a time. The page goes on until none is left and says how many are gone |

No answer says where a backup is or how it is made, and no page restores one: that is done on the server, by whoever looks after it.

**Operations:** `getBackupStatus`, `startBackup`, `logStepWithoutBackup`, `deleteOldSecurityLogs`, `deleteEmailMessagesBefore`, `deleteTaskHistory`.

## What is missing

| What | Why |
|---|---|
| The monthly questions of `FrmBackupReminder` | The server knows now when the last backup was good. Whether they are still wanted isn't decided; the Windows app asks them |
| **Save Defaults**: the day for the next time | A setting of the practice, which the Windows app stores |
| Folders, Restore, a copy to another database server, Optimize | Work of the server's administrator |
| History of the wiki | The wiki is being replaced |
