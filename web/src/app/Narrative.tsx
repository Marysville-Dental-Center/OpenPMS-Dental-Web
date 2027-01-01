// SPDX-License-Identifier: AGPL-3.0-or-later
// The words that go to a payer with a claim: written for the claim itself, or for one of its procedures before there is a claim.
import { NoteField } from "../ui/Field";

/** As long as DentalXChange takes it. */
export const longestNarrative = 2000;

export function NarrativeField({
  label,
  value,
  readOnly = false,
  onChange,
}: {
  label: string;
  value: string;
  readOnly?: boolean;
  onChange: (text: string) => void;
}) {
  return (
    <NoteField
      kind="Claim"
      label={label}
      value={value}
      readOnly={readOnly}
      hint={`${value.length}/${longestNarrative}`}
      onChange={(text) => onChange(text.slice(0, longestNarrative))}
    />
  );
}
