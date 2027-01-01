// SPDX-License-Identifier: AGPL-3.0-or-later
// The payment type that a charge gets from the setup of its card company, by clinic (FormPayment, GetPayTypeOfSetup).
import type { Lists as Rows } from "../../../app/lists";
import type { Source } from "./charge";

const edgeExpress = ["EdgeExpress", "EdgeExpressPaymentType"] as const;
const settings: Readonly<Partial<Record<Source, readonly [program: string, property: string]>>> = {
  PayConnect: ["PayConnect", "PaymentType"],
  PaySimple: ["PaySimple", "PaySimple Payment Type CC"],
  PaySimpleACH: ["PaySimple", "PaySimple Payment Type ACH"],
  MeetInTheCloudTerminal: ["MeetInTheCloud", "PaymentType"],
};

/** A clinic without a setting of its own has the practice's. `types`: those that aren't hidden; the first one counts where the setup has none of them. */
export function companyType(
  { Programs, ProgramProperties }: Rows<"Programs" | "ProgramProperties">,
  { Source, ClinicNum, types }: { Source: Source; ClinicNum: number; types: readonly number[] },
): number | undefined {
  const [program, property] = settings[Source] ?? edgeExpress;
  const ProgramNum = Programs.find(({ ProgName }) => ProgName === program)?.ProgramNum;
  const rows = ProgramProperties.filter((one) => one.ProgramNum === ProgramNum && one.PropertyDesc === property);
  const at = (clinic: number) => rows.find((one) => (one.ClinicNum ?? 0) === clinic);
  const type = Number((at(ClinicNum) ?? at(0))?.PropertyValue);
  return types.includes(type) ? type : types[0];
}
