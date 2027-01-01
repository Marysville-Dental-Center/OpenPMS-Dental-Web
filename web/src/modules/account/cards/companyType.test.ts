// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { companyType } from "./companyType";

const Programs = ["PayConnect", "PaySimple", "MeetInTheCloud", "EdgeExpress"].map((ProgName, at) => ({
  ProgramNum: at + 1,
  ProgName,
}));
const says = (ProgramNum: number, PropertyDesc: string, PropertyValue: string, ClinicNum: number | null = null) => ({
  ...{ ProgramNum, PropertyDesc, PropertyValue, ClinicNum },
});
const setup = {
  Programs,
  ProgramProperties: [
    says(1, "PaymentType", "22"),
    says(1, "PaymentType", "23", 5),
    says(1, "PaymentType", "", 6),
    says(2, "PaySimple Payment Type CC", "23"),
    says(2, "PaySimple Payment Type ACH", "24"),
    says(3, "PaymentType", "24"),
    says(4, "EdgeExpressPaymentType", "99"),
  ],
} as never;
const typeOf = (Source: Parameters<typeof companyType>[1]["Source"], ClinicNum = 0) =>
  companyType(setup, { Source, ClinicNum, types: [21, 22, 23, 24] });

test("each card company has its payment type, PaySimple one for cards and one for bank accounts", () => {
  expect(typeOf("PayConnect")).toBe(22);
  expect(typeOf("PaySimple")).toBe(23);
  expect(typeOf("PaySimpleACH")).toBe(24);
  expect(typeOf("MeetInTheCloudTerminal")).toBe(24);
});

test("a clinic's own type goes before the practice's; without one that is offered it is the first", () => {
  expect(typeOf("PayConnect", 5)).toBe(23);
  expect(typeOf("PayConnect", 7)).toBe(22);
  expect(typeOf("PayConnect", 6)).toBe(21);
  expect(typeOf("EdgeExpressCNP")).toBe(21);
});
