// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Setup > Appointments, by the word in the address.
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Where } from "../../../app/NotBuilt";
import { AppointmentRules } from "../AppointmentRules";
import { AppointmentTypes } from "../AppointmentTypes";
import { ApptFieldDefs } from "../FieldDefs";
import { Operatories } from "../Operatories";
import { RecallTypes } from "../RecallTypes";
import { SetupFrame } from "../SetupFrame";

const pages: Readonly<Record<string, ComponentType>> = {
  "appointment-field-defs": ApptFieldDefs,
  "appointment-rules": AppointmentRules,
  "appointment-types": AppointmentTypes,
  operatories: Operatories,
  "recall-types": RecallTypes,
};

export default function SetupAppointments({ page = "operatories" }: PageProps) {
  const Page = Object.hasOwn(pages, page) ? pages[page] : undefined;
  return <SetupFrame>{Page ? <Page key={page} /> : <Where id="setup-appointments" isPart />}</SetupFrame>;
}
