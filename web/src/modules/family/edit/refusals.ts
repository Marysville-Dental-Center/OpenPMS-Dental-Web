// SPDX-License-Identifier: AGPL-3.0-or-later
// What the API answers to the save: two questions that staff answer, what is said otherwise, and what is left to do after it.
import { ApiError } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import { showDayTime } from "./draft";
import type { Said } from "./save";

export type Refusal =
  | { kind: "ask"; title: string; text: string; yes: string; no: string; said: Said; AptNums?: readonly number[] }
  | { kind: "say"; title: string; text: string };

/** At most ten, as in the Windows app. */
function appointmentDays(appointments: readonly { AptDateTime: string }[]): string {
  const days = appointments.slice(0, 10).map((one) => showDayTime(one.AptDateTime));
  return `${days.join("\n")}${appointments.length > 10 ? "(...)" : ""}`;
}

export function refusalOf(error: unknown): Refusal {
  const { title, text } = troubleOf(error);
  const problem = error instanceof ApiError ? error.problem : undefined;
  switch (problem?.code) {
    case "duplicate_patient":
      return {
        kind: "ask",
        title: "Potential Duplicate Patient",
        text: "This patient might already exist.  Continue anyway?",
        yes: "OK",
        no: "Cancel",
        said: { isDuplicateOk: true },
      };
    case "future_appointments":
      return {
        kind: "ask",
        title: "Delete future appointments?",
        text: [
          "This patient has scheduled appointments in the future:",
          appointmentDays(problem.Appointments ?? []),
          "Would you like to delete them and set the patient to Deceased?",
        ].join("\n"),
        yes: "Yes",
        no: "No",
        said: { isDeletingAppointments: true },
        AptNums: problem.AptNums ?? [],
      };
    case "chart_number_taken": {
      const name = problem.references?.find((one) => one.name)?.name;
      return { kind: "say", title, text: name ? `This chart number is already in use by: ${name}` : text };
    }
    default:
      return { kind: "say", title, text };
  }
}

/** The appointments that staff agreed to delete, once the patient is saved. */
export const appointmentsGone = (AptNums: readonly number[]): Pick<Operations["deleteAppointments"], "Body"> => ({
  Body: { AptNums: [...AptNums], Source: "PatientDeceased" },
});

/** The consent did not reach the prescribing service: what it needs, or else why. */
export function consentNote(error: unknown): string {
  const problem = error instanceof ApiError ? error.problem : undefined;
  const missing = problem?.code === "erx_incomplete" ? (problem.errors ?? []) : [];
  if (missing.length === 0)
    return `The patient is saved, but the consent did not reach the prescribing service. ${refusalOf(error).text}`;
  const names = missing.map(({ message, field }) => (message ?? field).replace(/\.$/, ""));
  return `The patient is saved. The prescribing service needs more for the consent: ${names.join("; ")}.`;
}

const reasons: Partial<Record<string, string>> = {
  QuietHours: "it is outside the hours for texts",
  SendingDisabled: "texts are stopped for the practice",
  NotOnTestAllowlist: "only the test numbers can be texted now",
  DailyLimit: "the practice has sent the most texts it sends in a day",
  NotTextable: "the number cannot take texts",
  TooLate: "it is too late, more than five minutes after the change",
  CheckUnavailable: "Open PMS could not check whether a text may go",
  ProviderRejected: "the text service refused it",
  ProviderUnavailable: "the text service could not be reached",
};

/** Nothing when the text went, or none was due. The patient is saved whatever this says. */
export function optOutNote(text: Schemas["OptOutText"] | undefined): string | undefined {
  if (!text || text.State === "Sent" || text.State === "NotDue") return undefined;
  if (text.State === "Unknown")
    return "Texts are off for this patient. The text that confirms it was handed over, but the text service has not answered yet. The patient's texts show whether it went. Do not send another.";
  const reason = reasons[text.Reason ?? ""];
  return `Texts are off for this patient. The text that confirms it was not sent${reason ? `: ${reason}` : ""}.`;
}
