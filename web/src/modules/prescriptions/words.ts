// SPDX-License-Identifier: AGPL-3.0-or-later
// What to say when a request about prescriptions was refused, in the old windows' words where they had some.
import { ApiError } from "../../api/client";
import { troubleOf } from "../../app/problems";

const known: Record<string, string> = {
  provider_term: "The provider selected has a Term Date prior to today. Please select another provider.",
  erx_off: "eRx is turned off. It can be turned on in Setup > Program Links > eRx.",
  not_by_server: "Here the Windows app asks this service itself. Use the Windows app for it.",
  no_provider: "Logged in user must be associated with a provider to access this feature.",
  no_erx_user:
    "This user must be associated with a provider or an employee, and have an ID at the prescribing service. The security admin must make this change.",
  no_prescriber_user: "The selected provider's user has no DoseSpot user ID. Enter it in Security > User Edit.",
  several_prescriber_users: "More than one user with a DoseSpot user ID is linked to the selected provider.",
};

/** In one text, with everything that is missing where the API names it. */
export function wordsFor(error: unknown): string {
  const own = error instanceof ApiError ? known[error.code] : undefined;
  if (own) return own;
  const { title, text } = troubleOf(error);
  const missing = error instanceof ApiError ? (error.problem.errors ?? []).map(({ message }) => message) : [];
  const sentences = [title, text, ...missing].flatMap((one) => (one ? [one.replace(/\.$/, "")] : []));
  return `${sentences.join(". ")}.`;
}
