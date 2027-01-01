// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Patient as a field: one patient, found as in the panel Select Patient, for a form that is about somebody else than the one whose page it
// is. It selects nobody for the other pages.
import { useMemo, useState } from "react";
import { shortDate, useToday } from "../ui/dates";
import type { FieldProps } from "../ui/Field";
import { FindField } from "../ui/FindField";
import { nameOf, type PatientRow, usePatient, usePatients } from "./patient";
import { searchesFor } from "./patient-search";
import { troubleOf } from "./problems";
import { usePatientSearch, useSettled } from "./usePatientSearch";

/** Who isn't among so many is found sooner with another letter. */
const limit = 12;

const notOpen =
  "This patient is assigned to a clinic that you are not authorized for. Contact an Administrator to grant you access.";

const aboutOf = ({ Birthdate, WirelessPhone, HmPhone, PatNum }: PatientRow) =>
  [Birthdate && shortDate(Birthdate), WirelessPhone || HmPhone, `#${PatNum}`].filter(Boolean).join(" · ");

export interface PatientFieldProps extends FieldProps {
  value: number | null;
  /** With the row of who was chosen: the name is there without another request. */
  onChange: (PatNum: number | null, row: PatientRow | null) => void;
  canBeNone?: boolean;
  none?: string;
  readOnly?: boolean;
}

export function PatientField({ value, onChange, fault, ...field }: PatientFieldProps) {
  const today = useToday();
  const { PatNum, recent } = usePatient();
  const [typed, setTyped] = useState("");
  const [refused, setRefused] = useState(false);
  const [last, setLast] = useState<PatientRow | null>(null);

  const searches = useMemo(() => searchesFor(typed, today), [typed, today]);
  const settled = useSettled(searches);
  const found = usePatientSearch(settled, limit);
  const isSearching = searches.length > 0;
  const isCurrent = !isSearching || (settled === searches && !found.isFetching && !found.isPlaceholderData);
  // Before one types: who is selected, and the ones before.
  const before = usePatients(isSearching ? [] : [...new Set([...(PatNum === null ? [] : [PatNum]), ...recent])]);
  const rows = (isSearching ? found.data?.rows : before.rows) ?? [];
  const isKnown = value === null || last?.PatNum === value;
  const chosen = usePatients(isKnown ? [] : [value]);
  const own = last?.PatNum === value ? last : chosen.rows?.[0];

  const trouble = isSearching && found.error ? troubleOf(found.error) : null;
  const says = trouble
    ? `${trouble.title}. ${trouble.text}`
    : !isSearching
      ? "Type a name, birth date, phone, or number."
      : !isCurrent
        ? "Searching"
        : rows.length === 0
          ? "Nobody found."
          : `${rows.length}${found.data?.hasMore ? " or more" : ""} found`;
  return (
    <FindField
      {...field}
      fault={refused ? notOpen : fault}
      value={value}
      text={own ? nameOf(own) : value === null ? "" : `#${value}`}
      found={rows.map((row) => ({ value: row.PatNum, text: nameOf(row), about: aboutOf(row) }))}
      search={{ onType: setTyped, isCurrent, says, head: isSearching ? undefined : "Recent" }}
      onChange={(next) => {
        const row = rows.find((one) => one.PatNum === next) ?? null;
        const isOff = row?.MayOpen === false;
        setRefused(isOff);
        if (isOff) return;
        setLast(row);
        onChange(next, row);
      }}
    />
  );
}
