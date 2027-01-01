// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Setup > Family / Insurance about patients, by the word in the address.
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Where } from "../../../app/NotBuilt";
import { FieldDisplay } from "../patients/FieldDisplay";
import { PatientFields } from "../patients/PatientFields";
import { RequiredFieldsPage } from "../patients/RequiredFieldsPage";
import { SetupFrame } from "../SetupFrame";

const pages: Readonly<Record<string, ComponentType>> = {
  "field-display": FieldDisplay,
  "patient-field-defs": PatientFields,
  "required-fields": RequiredFieldsPage,
};

export default function SetupPatients({ page = "patient-field-defs" }: PageProps) {
  const Page = Object.hasOwn(pages, page) ? pages[page] : undefined;
  return <SetupFrame>{Page ? <Page key={page} /> : <Where id="setup-patients" isPart />}</SetupFrame>;
}
