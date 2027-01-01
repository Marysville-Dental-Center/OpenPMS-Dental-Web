# Pharmacies (`pharmacies`)

**Address** `/lists/pharmacies` · **size** S · **phase** 6 · [parity.md](../parity.md#lists)

The windows are `FormPharmacies` and `FormPharmacyEdit`.

**Status.** 2027-01-01. Built.

| Rule | Read in |
|---|---|
| The store name is needed; phone and fax have ten digits or are blank | `FormPharmacyEdit:95` |
| Clinics: only those that one may see are offered. The others that the pharmacy has stay as they are | `Pharmacies.SaveWithClinics` |
| A pharmacy is saved with its clinics at once | `savePharmacy` |

**Operations:** `getPharmacyWhole`, `savePharmacy`, `deletePharmacy`, `listPharmClinics`.

## What is missing

| What | Why |
|---|---|
| Calling a number from the list | With the softphone |
| None and OK | Only where one chooses a pharmacy for a patient, which is a field there |
