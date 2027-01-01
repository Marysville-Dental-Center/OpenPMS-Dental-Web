// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be merged, by the word in the address. The first seven stood in the menu of the Windows app, the others in their own lists.
import type { ComponentType } from "react";
import {
  BillingTypes,
  Carriers,
  Employers,
  ImageCategories,
  Medications,
  Problems,
  Providers,
  Referrals,
} from "./lists";
import type { MergeKind } from "./names";
import { Patients } from "./Patients";
import { Allergies, DiscountPlans, InsurancePlans } from "./plans";

export const pageOf: Readonly<Record<MergeKind, ComponentType>> = {
  "billing-types": BillingTypes,
  "discount-plans": DiscountPlans,
  "image-categories": ImageCategories,
  medications: Medications,
  patients: Patients,
  providers: Providers,
  referrals: Referrals,
  allergies: Allergies,
  carriers: Carriers,
  employers: Employers,
  "insurance-plans": InsurancePlans,
  problems: Problems,
};
