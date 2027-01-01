# Security (`security`)

**Address** `/setup/security`, with `?view=` `groups`, `accounts`, `global`, `badges`, `alerts` · **size** L · **phase** 6 · [parity.md](../parity.md#setup)

Who may do what. The windows are `FormSecurity` with `UserControlSecurityUserGroup` and `UserControlSecurityTree`, `FormUserEdit`, `FrmUserGroupEdit`, `FormGroupPermEdit`, `FormGlobalSecurity`,
`FormSecurityLock`, `FormWindowsAccounts`, `FrmBadgeEdit`, `FormAlertCategorySetup` and `FrmAlertCategoryEdit`.

**Status.** 2027-01-01. Built, but for what stands at the end.

| Part | Rule | Read in |
|---|---|---|
| Users | Filters by name, group, clinic and kind. With Employees or Providers chosen the name is theirs. Students and Instructors only where the practice has a dental school | `UserControlSecurityUserGroup:200` |
| User Edit | At least one group. The default clinic is one of those to which the user is restricted; with none chosen any more the user sees every clinic, which is asked. All as the default clinic takes the others away | `FormUserEdit:640` |
| What the user may do | The part Permissions shows what the chosen groups give together: of a limit the one that gives most, and an adjustment type is denied only when each group denies it | `securityTreeUser`, `GroupPermissions.HasPermissionForAdjType` |
| Add User | With Security Admin everything. With Add New User alone: the practice's default group, no provider, and from somebody who is restricted to clinics only some of their own. While there is no default group, or it has Security Admin, the button says so | `FormUserEdit:610`, `UserRules.cs` |
| No Windows account | The user is saved, and it says that nobody can sign in as them yet. Hiding, unlinking or taking Security Admin from the last administrator who gets in is asked about | `FormUserEdit.TellWithoutWindowsAccount`, `RiskyStepL.ConfirmLastAdmin` |
| Badge ID | The number that is stored is never told. Blank keeps it here; in Security Badges blank takes it away, and is asked. An administrator's badge is changed by administrators only. A card that is swiped takes the place of what was typed | `FrmBadgeEdit`, `BadgeSwipe.cs` |
| DoseSpot User ID | One that somebody else has: whether it is taken from them is asked, with their names | `FormUserEdit:740` |
| Copy User | The groups, clinics and alerts of the other one, with "(Copy)" behind the name | `FormSecurity:90` |
| User Groups | Each tick is saved at once. A permission with a limit asks for a date or for days, never both, 3,000 days at most. What comes along or goes with another one, the server does, and says it when the last administrators would lose theirs. Taking Security Admin from a group whose members are the only administrators with a Windows account is asked about by name | `UserControlSecurityTree:706`, `FormGroupPermEdit` |
| Reports, adjustment types | Given or denied one by one, or all with those that are added later | `FormSecurity:190` |
| Windows Accounts | What needs a look: no account, never signed in, hidden and still linked, the same account twice, another domain. The last administrator with an account is asked about | `FormWindowsAccounts`, `WindowsAccountList.cs` |
| Alert Categories | Internal ones are only read; a copy of one can be changed. Kinds that the page doesn't know stay | `FrmAlertCategoryEdit` |
| Global Security Settings | Made and saved like a page of [Preferences](setup.md#preferences) | `FormGlobalSecurity` |
| Global Lock | A date or days; more than ten years of days is asked, and Cancel saves nothing. Not while the Central Management Tool keeps it | `FormSecurityLock` |

`tools/permissions.py` makes the tree, its explanations and the list of the permissions with a limit from the Windows app's source.

**Operations:** `listUserods`, `getUserodWhole`, `saveUserod`, `copyUserod`, `unlockUserod`, `setUserodBadgeId`, `listGroupPermissions`, `setUserGroupPermissions`, `setItemPermissions`, `getUserGroup`,
`createUserGroup`, `updateUserGroup`, `deleteUserGroup`, `getAlertCategory`, `saveAlertCategory`, `copyAlertCategory`, `deleteAlertCategory`, `savePreferences`.
**Permissions:** `SecurityAdmin`; `AddNewUser` for new users; `BadgeIdEdit` for badges.

## What is missing

| What | Why |
|---|---|
| Passwords: a new one, start passwords, **Require Password Reset**, the rules for strong passwords and the column **Strong Pwd** | Staff sign in with their Windows account, in the Windows app too; nobody has a password of the program any more |
| Windows Accounts: **In Windows**, and **Link to Same Name** | Only a computer in the domain can ask the domain |
| The domain's path and its switch | The Windows app tests the path against the domain before it is saved; the page shows them |
| Users of the Central Manager | They are changed in its own tool |
