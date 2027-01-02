// SPDX-License-Identifier: AGPL-3.0-or-later
// A field for one code of a code system: by a word of its description or by its number. The tables are long, so the server searches.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useSettled } from "../../../app/usePatientSearch";
import { FindField } from "../../../ui/FindField";
import { faultText } from "../asking";
import { rxNormAsked } from "./clinical";

export type System = "icd9" | "icd10" | "snomed" | "rxnorm" | "cpt" | "hcpcs";

/** They change only when the practice imports them. */
const old = { types: ["codesystem.updated"] };
const most = 30;
interface Found {
  code: string;
  text: string;
}

/** What is asked: these words, or this one code. All of them stand here, so that the hooks stay the same. */
function useCodes(system: System, asked: { Search?: string; code?: string }) {
  const { Search = "", code = "" } = asked;
  const isOn = (one: System) => one === system && (Search.length >= 2 || code !== "");
  const how = (one: System) => ({ isOn: isOn(one), old, keepsLast: true });
  const words = { ...(Search && { Search }), Limit: most };
  const icd9 = useApi("listICD9s", { Query: { ...words, ...(code && { ICD9Code: code }) } }, how("icd9"));
  const icd10 = useApi("listIcd10s", { Query: { ...words, ...(code && { Icd10Code: code }) } }, how("icd10"));
  const snomed = useApi("listSnomeds", { Query: { ...words, ...(code && { SnomedCode: code }) } }, how("snomed"));
  const rxnorm = useApi(
    "listRxNorms",
    {
      Query: {
        ...words,
        ...rxNormAsked(Search),
        ...(code && { RxCui: code }),
      },
    },
    how("rxnorm"),
  );
  const cpt = useApi("listCpts", { Query: { ...words, ...(code && { CptCode: code }) } }, how("cpt"));
  const hcpcs = useApi("listHcpcses", { Query: { ...words, ...(code && { HcpcsCode: code }) } }, how("hcpcs"));
  const answer = { icd9, icd10, snomed, rxnorm, cpt, hcpcs }[system];
  const found: readonly Found[] | undefined = {
    icd9: icd9.data?.data.Items.map((one) => ({ code: one.ICD9Code ?? "", text: one.Description ?? "" })),
    icd10: icd10.data?.data.Items.map((one) => ({ code: one.Icd10Code ?? "", text: one.Description ?? "" })),
    snomed: snomed.data?.data.Items.map((one) => ({ code: one.SnomedCode ?? "", text: one.Description ?? "" })),
    rxnorm: rxnorm.data?.data.Items.map((one) => ({ code: one.RxCui ?? "", text: one.Description ?? "" })),
    cpt: cpt.data?.data.Items.map((one) => ({ code: one.CptCode ?? "", text: one.Description ?? "" })),
    hcpcs: hcpcs.data?.data.Items.map((one) => ({ code: one.HcpcsCode ?? "", text: one.DescriptionShort ?? "" })),
  }[system];
  return { found, error: answer.error, isCurrent: !answer.isFetching && !answer.isPlaceholderData };
}

export function CodeField({
  label,
  system,
  value,
  hint,
  readOnly = false,
  onChange,
}: {
  label: string;
  system: System;
  /** An empty text is none. */
  value: string;
  hint?: string | undefined;
  readOnly?: boolean;
  onChange: (code: string, text: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const settled = useSettled(typed).trim();
  const isLong = typed.trim().length >= 2;
  const { found, error, isCurrent: isThere } = useCodes(system, { Search: isLong ? settled : "" });
  const isCurrent = !isLong || (settled === typed.trim() && isThere);
  const rows = isLong && found ? found : [];
  const own = useCodes(system, { code: value });
  const words = value && own.found?.find(({ code }) => code === value)?.text;
  const says = !isLong
    ? "Type two letters of it, or the code."
    : error
      ? faultText(error)
      : !isCurrent
        ? "Searching"
        : rows.length === 0
          ? "Nothing found. The code system may not be imported yet."
          : rows.length === most
            ? `The first ${most}. More letters find less.`
            : `${rows.length} found`;
  const isNarrow = system === "rxnorm" && isLong && rxNormAsked(typed).HasDigits === false;
  return (
    <FindField
      label={label}
      hint={hint}
      readOnly={readOnly}
      canBeNone
      none="None"
      value={value || null}
      text={words ? `${value} - ${words}` : value}
      found={rows.map(({ code, text }) => ({ value: code, text, about: code }))}
      search={{ onType: setTyped, isCurrent, says: isNarrow ? `${says}. For a strength, type its number too.` : says }}
      onChange={(code) => onChange(code ?? "", rows.find((one) => one.code === code)?.text ?? "")}
    />
  );
}
