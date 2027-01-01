// SPDX-License-Identifier: AGPL-3.0-or-later
// The fees of one code in every schedule: for everybody, and those of a clinic or provider (FormProcCodeEdit.cs, FormProcCodeEditMore.cs).
import { useMemo, useRef, useState } from "react";
import type { ListRows } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { shortDate, useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { showMoney, toCents } from "../../../ui/money";
import { Failed, Loading } from "../../../ui/States";
import { FeeCell } from "./FeeCell";
import { type Fee, type FeeSched, indexOf, schedsShown } from "./fees";
import type { Code } from "./list";
import styles from "./ProcedureCodes.module.css";
import { feeIn, useCodeFees, useFeeSave, useMayEditFee } from "./useFees";

const all = -1;
/** Here one sees that there is a row that says "no fee", as one may want to delete it. */
const textOf = (fee: Fee | undefined) => (fee ? showMoney(toCents(fee.Amount ?? 0)) : "");

export function CodeFees({
  code,
  lists,
  clinics,
}: {
  code: Code;
  lists: {
    FeeScheds: readonly FeeSched[];
    Clinics: readonly ListRows["Clinics"][];
    Providers: readonly ListRows["Providers"][];
  };
  clinics: Parameters<typeof useMayEditFee>[0];
}) {
  const today = useToday();
  const { data, error, refetch } = useCodeFees(code.CodeNum, today);
  const blocked = useMayEditFee(clinics);
  const clinicName = (key: number) => lists.Clinics.find(({ ClinicNum }) => ClinicNum === key)?.Abbr ?? "Default";
  const providerName = (key: number) => lists.Providers.find(({ ProvNum }) => ProvNum === key)?.Abbr ?? "";
  const put = useFeeSave(today, null, { groups: [], isGrouped: false, clinicName });
  const scheds = useMemo(() => schedsShown(lists.FeeScheds), [lists.FeeScheds]);
  const [clinic, setClinic] = useState(all);
  const [provider, setProvider] = useState(all);
  const box = useRef<HTMLDivElement>(null);
  const fees = data?.data.Items;
  const index = useMemo(() => indexOf(fees ?? [], today), [fees, today]);
  const moveFrom = (cell: string) => (by: 1 | -1) => {
    const fields = [...(box.current?.querySelectorAll<HTMLInputElement>("[data-cell]") ?? [])];
    const next = fields[fields.findIndex((field) => field.dataset.cell === cell) + by];
    if (next) next.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  };
  if (!fees) {
    const trouble = error ? troubleOf(error) : null;
    return trouble ? (
      <Failed title={trouble.title} request={trouble.request} onRetry={() => void refetch()}>
        <p>{trouble.text}</p>
      </Failed>
    ) : (
      <Loading>Reading the fees</Loading>
    );
  }
  const hasClinics = clinics?.Enabled ?? false;
  const atOf = (one: Fee) => scheds.findIndex(({ FeeSchedNum }) => FeeSchedNum === one.FeeSched);
  const abbr = (one: Fee) => `${clinicName(one.ClinicNum ?? 0)} ${providerName(one.ProvNum ?? 0)}`;
  const more = [...index.values()].filter((one) => (one.ClinicNum || one.ProvNum) && atOf(one) >= 0);
  const shown = more
    .filter(
      (one) =>
        (clinic === all || (one.ClinicNum ?? 0) === clinic) && (provider === all || (one.ProvNum ?? 0) === provider),
    )
    .sort((one, other) => atOf(one) - atOf(other) || abbr(one).localeCompare(abbr(other)));
  const some = new Set(more.map(({ ProvNum }) => ProvNum));
  const cellOf = (sched: FeeSched, fee: Fee | undefined, place: { clinic: number; provider: number }, name: string) => {
    const column = { sched, place: { sched: sched.FeeSchedNum, ...place } };
    // The other clinics of a schedule group follow: the server sees to it, as for the window Edit Fee.
    const why = blocked(column);
    const cell = `${sched.FeeSchedNum}-${place.clinic}-${place.provider}`;
    return (
      <FeeCell
        name={name}
        cell={cell}
        text={textOf(fee)}
        why={why.needs ? `Needs the permission "${why.needs}"` : why.why}
        onDone={(text) => put(text, fee, column, code)}
        onMove={moveFrom(cell)}
      />
    );
  };
  return (
    <div ref={box} className={styles.fees}>
      <table>
        <caption>Default Fees</caption>
        <thead>
          <tr>
            <th scope="col">Sched</th>
            <th scope="col" className={styles.amount}>
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {scheds.map((sched) => (
            <tr key={sched.FeeSchedNum}>
              <td>{sched.Description}</td>
              <td>
                {cellOf(
                  sched,
                  feeIn(index, code.CodeNum, { sched, place: { sched: sched.FeeSchedNum, clinic: 0, provider: 0 } }),
                  { clinic: 0, provider: 0 },
                  `Default fee, ${sched.Description}`,
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {more.length > 0 && (
        <>
          <div className={styles.sieve}>
            {hasClinics && (
              <ChoiceField
                label="Clinic"
                value={clinic}
                choices={[
                  { value: all, text: "All clinics" },
                  { value: 0, text: "Default" },
                  // every clinic: of the limited ones only their own, hidden ones too, as they have fees.
                  ...lists.Clinics.filter(
                    ({ ClinicNum }) => !clinics?.IsRestricted || clinics.ClinicNums.includes(ClinicNum),
                  ).map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
                ]}
                onChange={setClinic}
              />
            )}
            <ChoiceField
              label="Provider"
              value={provider}
              choices={[
                { value: all, text: "All providers" },
                { value: 0, text: "Default (none)" },
                ...lists.Providers.filter(({ IsHidden, ProvNum }) => !IsHidden || some.has(ProvNum)).map(
                  ({ ProvNum, Abbr }) => ({ value: ProvNum, text: Abbr }),
                ),
              ]}
              onChange={setProvider}
            />
          </div>
          <table>
            <caption>More Fees, of one provider or clinic</caption>
            <thead>
              <tr>
                <th scope="col">Schedule</th>
                {hasClinics && <th scope="col">Clinic</th>}
                <th scope="col">Provider</th>
                <th scope="col" className={styles.amount}>
                  Amount
                </th>
                <th scope="col">Effective</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((fee) => {
                const sched = scheds[atOf(fee)];
                if (!sched) return null;
                const place = { clinic: fee.ClinicNum ?? 0, provider: fee.ProvNum ?? 0 };
                const who = [place.clinic && clinicName(place.clinic), providerName(place.provider)].filter(Boolean);
                return (
                  <tr key={fee.FeeNum}>
                    <td>{sched.Description}</td>
                    {hasClinics && <td>{place.clinic ? clinicName(place.clinic) : ""}</td>}
                    <td>{providerName(place.provider)}</td>
                    <td>{cellOf(sched, fee, place, `Fee, ${sched.Description}, ${who.join(", ")}`)}</td>
                    <td>{fee.DateEffective && fee.DateEffective > "1880" ? shortDate(fee.DateEffective) : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      <p className={styles.quiet}>
        A fee is saved when you leave its field. Cancel doesn't take it back; Undo, which shows then, does. -1.00 says
        that there is no fee here. A first fee for a provider or clinic is made in the list of codes.
      </p>
    </div>
  );
}
