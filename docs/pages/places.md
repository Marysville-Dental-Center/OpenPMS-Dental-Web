# Sites, counties, zip codes, states (`places`)

**Address** `/lists/places`, with `?view=sites`, `counties`, `zip-codes` or `states` for one alone · **size** S · **phase** 6 · [parity.md](../parity.md#lists)

The windows are `FrmSites`, `FrmSiteEdit`, `FormCounties`, `FrmCountyEdit`, `FrmZipCodes`, `FrmZipCodeEdit`, `FormStateAbbrs` and `FormStateAbbrEdit`.

**Status.** 2027-01-01. Built.

| | Rule | Read in |
|---|---|---|
| Site | A description is needed. Leaving the zip code brings the city and the state where neither is there; with several towns one chooses. One that the list doesn't have is added from there, and **Edit Zip** under the arrow changes one of the list; either brings its town | `FrmSiteEdit:97`, `FrmSiteEdit:150` |
| County | A name that no other has, whatever its capitals. Delete: not while a patient lives there | `Counties.GetNameProblem` |
| Zip code | City, state and zip code are needed. Those used frequently are offered where one types an address | `FrmZipCodeEdit:95` |
| State | Description and abbreviation are needed. The length of a Medicaid ID only where it is enforced | `FormStateAbbrEdit:60` |

In Canada the fields are Postal Code and Province.

**Operations:** read, add, change and delete of `County`, `Site`, `StateAbbr` and `ZipCode`.
**Permission:** `Setup` to change sites, counties and states.
