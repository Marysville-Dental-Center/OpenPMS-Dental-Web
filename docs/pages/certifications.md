# Certifications (`certifications`)

**Address** `/certifications`, with `?employee=`, or `?view=complete` and `cert=` · **size** S · **phase** 6 · [parity.md](../parity.md#manage)

What employees have to learn, and who has completed it. The windows are `FormCertifications`, `FormCertEmployee`, `FormCertificationSetup` and `FormCertificationEdit`.

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/certifications`, but for what stands under [What is missing](#what-is-missing).

| What | Rule | Code |
|---|---|---|
| Category | The certifications of one employee by category, in the practice's order, with date and note. Employees are found by first name, or by whom they report to | `CertificationsPage.tsx`, `certifications.ts` |
| Show Only Incomplete, Sort By Date Completed | By date the latest stand first. With only the incomplete ones there is nothing to sort | `certifications.ts` |
| Cert Complete | One certification with those who have it, by first name or the latest first | `CertificationsPage.tsx` |
| A completion | Entered in its line, with `CertificationEmployee`. The date is today or before. Deleted after a question | `Completion.tsx` |
| Setup | With `CertificationSetup`: the order within a category, name, wiki page, hidden, another category. One that somebody has completed is hidden and not deleted | `SetupPanel.tsx` |
| Hidden | A hidden certification, one in a hidden category, and a hidden employee aren't shown | `certifications.ts` |

**Operations:** `listCerts`, `getCert`, `createCert`, `updateCert`, `deleteCert`, `reorderCerts`, `listCertEmployees`, `getCertEmployee`, `createCertEmployee`, `updateCertEmployee`,
`deleteCertEmployee`.

## On paper

**Print** stands over each of the two lists: one employee's certifications, or who has completed one (`FormCertifications:448`). The line in the audit trail goes first; without it nothing is printed.

## What is missing

| What | Why |
|---|---|
| Opening the wiki page | The wiki leaves both programs. The name of the page stands there as text |
