// SPDX-License-Identifier: AGPL-3.0-or-later
// What the API answers, by the names that this page uses.
import type { Operations, Schemas } from "../../api/types";

export type Visits = Schemas["PatientAppointments"];
export type Visit = Schemas["PatientAppointmentShown"];
/** One appointment with its times and its status, which `Visits` doesn't have. */
export type Times = Schemas["Appointment"];
export type LabCase = Schemas["LabCase"];
export type Account = Schemas["AccountModule"];
export type Entry = Schemas["AccountEntry"];
export type Insurance = Schemas["PatPlanSummary"];
export type Commlog = Schemas["Commlog"];
export type FormsDue = Operations["listFormsDue"]["Answer"];
export type Task = Schemas["Task"];
