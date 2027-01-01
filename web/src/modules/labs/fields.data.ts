// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of Lab Order Edit and of a result that only a message needs: numbers, codes and who gave them. They stand folded below the others.
import { addressTypes, identifierTypes, nameTypes, states } from "./codes.data";
import type { Order, Result } from "./results";

type Choices = Readonly<Record<string, string>>;
export interface FieldGroup<F> {
  title: string;
  fields: readonly (readonly [field: keyof F & string, label: string, choices?: Choices])[];
}
const stateNames: Choices = Object.fromEntries(states.map((state) => [state, state]));

/** Only for an order whose number isn't given by itself. */
export const placerNumber: FieldGroup<Order> = {
  title: "Placer Order Number",
  fields: [
    ["PlacerOrderNum", "ID"],
    ["PlacerOrderNamespace", "Namespace ID"],
    ["PlacerOrderUniversalID", "Universal ID"],
    ["PlacerOrderUniversalIDType", "Identifier Type"],
  ],
};
export const orderFields: readonly FieldGroup<Order>[] = [
  {
    title: "Filler Order Number",
    fields: [
      ["FillerOrderNum", "ID"],
      ["FillerOrderNamespace", "Namespace ID"],
      ["FillerOrderUniversalID", "Universal ID"],
      ["FillerOrderUniversalIDType", "Identifier Type"],
    ],
  },
  {
    title: "Placer Order Group Number",
    fields: [
      ["PlacerGroupNum", "ID"],
      ["PlacerGroupNamespace", "Namespace ID"],
      ["PlacerGroupUniversalID", "Universal ID"],
      ["PlacerGroupUniversalIDType", "Identifier Type"],
    ],
  },
  {
    title: "Ordering Provider",
    fields: [
      ["OrderingProviderID", "ID"],
      ["OrderingProviderIdentifierTypeCode", "Identifier Type", identifierTypes],
      ["OrderingProviderLName", "Last Name"],
      ["OrderingProviderFName", "First Name"],
      ["OrderingProviderMiddleNames", "Middle Name"],
      ["OrderingProviderPrefix", "Prefix"],
      ["OrderingProviderSuffix", "Suffix"],
      ["OrderingProviderNameTypeCode", "Name Type", nameTypes],
      ["OrderingProviderAssigningAuthorityNamespaceID", "Assigning Authority, Namespace ID"],
      ["OrderingProviderAssigningAuthorityUniversalID", "Assigning Authority, Universal ID"],
      ["OrderingProviderAssigningAuthorityIDType", "Assigning Authority, Identifier Type"],
    ],
  },
  {
    title: "Service Identifier (LOINC Codes)",
    fields: [
      ["UsiID", "Observation ID"],
      ["UsiCodeSystemName", "Code System"],
      ["UsiIDAlt", "Alt Observation ID"],
      ["UsiCodeSystemNameAlt", "Alt Code System"],
      ["UsiTextAlt", "Alt Observation Text"],
      ["UsiTextOriginal", "Original Text"],
    ],
  },
];

export const codedValue: FieldGroup<Result> = {
  title: "Coded Element",
  fields: [
    ["ObservationValueCodedElementText", "Text"],
    ["ObservationValueCodedElementID", "ID"],
    ["ObservationValueCodedElementCodeSystemName", "Code System"],
    ["ObservationValueCodedElementTextAlt", "Alt Text"],
    ["ObservationValueCodedElementIDAlt", "Alt ID"],
    ["ObservationValueCodedElementCodeSystemNameAlt", "Alt Code System"],
    ["ObservationValueCodedElementTextOriginal", "Original Text"],
  ],
};
export const resultFields: readonly FieldGroup<Result>[] = [
  {
    title: "Observation Identifier (LOINC Codes)",
    fields: [
      ["ObservationIdentifierID", "ID"],
      ["ObservationIdentifierCodeSystemName", "Code System"],
      ["ObservationIdentifierIDAlt", "Alt ID"],
      ["ObservationIdentifierCodeSystemNameAlt", "Alt Code System"],
      ["ObservationIdentifierTextAlt", "Alt Text"],
      ["ObservationIdentifierTextOriginal", "Original Text"],
      ["ObservationIdentifierSub", "Sub ID"],
    ],
  },
  {
    title: "Units of Measure",
    fields: [
      ["UnitsText", "Text"],
      ["UnitsCodeSystemName", "Code System"],
      ["UnitsIDAlt", "Alt ID"],
      ["UnitsCodeSystemNameAlt", "Alt Code System"],
      ["UnitsTextAlt", "Alt Text"],
      ["UnitsTextOriginal", "Original Text"],
    ],
  },
  {
    title: "Performing Organization",
    fields: [
      ["PerformingOrganizationName", "Name"],
      ["PerformingOrganizationIdentifier", "ID"],
      ["PerformingOrganizationIdentifierTypeCode", "Identifier Type", identifierTypes],
      ["PerformingOrganizationAddressStreet", "Street"],
      ["PerformingOrganizationAddressOtherDesignation", "Other Designation"],
      ["PerformingOrganizationAddressCity", "City"],
      ["PerformingOrganizationAddressStateOrProvince", "State", stateNames],
      ["PerformingOrganizationAddressZipOrPostalCode", "Zip"],
      ["PerformingOrganizationAddressCountryCode", "Country"],
      ["PerformingOrganizationAddressCountyOrParishCode", "County"],
      ["PerformingOrganizationAddressAddressType", "Address Type", addressTypes],
      ["PerformingOrganizationNameAssigningAuthorityNamespaceId", "Assigning Authority, Namespace ID"],
      ["PerformingOrganizationNameAssigningAuthorityUniversalId", "Assigning Authority, Universal ID"],
      ["PerformingOrganizationNameAssigningAuthorityUniversalIdType", "Assigning Authority, Identifier Type"],
    ],
  },
  {
    title: "Medical Director",
    fields: [
      ["MedicalDirectorLName", "Last Name"],
      ["MedicalDirectorFName", "First Name"],
      ["MedicalDirectorMiddleNames", "Middle Name"],
      ["MedicalDirectorPrefix", "Prefix"],
      ["MedicalDirectorSuffix", "Suffix"],
      ["MedicalDirectorNameTypeCode", "Name Type", nameTypes],
      ["MedicalDirectorID", "ID"],
      ["MedicalDirectorIdentifierTypeCode", "Identifier Type", identifierTypes],
      ["MedicalDirectorAssigningAuthorityNamespaceID", "Assigning Authority, Namespace ID"],
      ["MedicalDirectorAssigningAuthorityUniversalID", "Assigning Authority, Universal ID"],
      ["MedicalDirectorAssigningAuthorityIDType", "Assigning Authority, Identifier Type"],
    ],
  },
];
