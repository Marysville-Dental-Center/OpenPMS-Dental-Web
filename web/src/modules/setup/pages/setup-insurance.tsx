// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Setup > Family / Insurance, by the word in the address.
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Where } from "../../../app/NotBuilt";
import { BlueBookPage } from "../insurance/BlueBookPage";
import { Categories } from "../insurance/Categories";
import { ClaimForms } from "../insurance/ClaimForms";
import { Clearinghouses } from "../insurance/Clearinghouses";
import { FilingCodes } from "../insurance/FilingCodes";
import { PayerIds } from "../insurance/PayerIds";
import { Payers } from "../insurance/Payers";
import { Predeterminations } from "../insurance/Predeterminations";
import { verificationPage } from "../insurance/pages";
import { SettingsPage } from "../preferences/SettingsPage";
import { SetupFrame } from "../SetupFrame";

const pages: Readonly<Record<string, ComponentType>> = {
  "claim-forms": ClaimForms,
  "clearinghouse-payers": Payers,
  clearinghouses: Clearinghouses,
  "insurance-blue-book": BlueBookPage,
  "insurance-categories": Categories,
  "insurance-filing-codes": FilingCodes,
  "insurance-verification": () => <SettingsPage page={verificationPage} where="Setup > Family / Insurance" />,
  "payer-ids": PayerIds,
  predeterminations: Predeterminations,
};

export default function SetupInsurance({ page = "insurance-categories" }: PageProps) {
  const Page = Object.hasOwn(pages, page) ? pages[page] : undefined;
  return <SetupFrame>{Page ? <Page key={page} /> : <Where id="setup-insurance" isPart />}</SetupFrame>;
}
