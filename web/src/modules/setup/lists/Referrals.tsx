// SPDX-License-Identifier: AGPL-3.0-or-later
// Referrals (FrmReferralSelect.xaml.cs): doctors, patients and other sources in one list.
import { useCallEntry } from "../../../app/call";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { Mark } from "../../../ui/Mark";
import styles from "./Lists.module.css";
import { NewReferral } from "./NewReferral";
import { ReferralPanel } from "./ReferralPanel";
import { Rows } from "./Rows";
import { nameOf, type Referral, removeText, wordsIn } from "./referral";
import { useSources } from "./useSources";

export function Referrals() {
  const { rows, error, refetch, sieve, specialtyOf, shared, referrals, remove } = useSources();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const call = useCallEntry();
  return (
    <Rows<Referral, object>
      title="Referrals"
      one="referral"
      rows={rows}
      error={error}
      onRetry={refetch}
      allowed={missing("ReferralAdd")}
      allowedDelete={missing("ReferralEdit")}
      rowKey={(row) => row.ReferralNum}
      nameOf={nameOf}
      menuOf={(row) => [call(row.Telephone, nameOf(row))]}
      wordsOf={wordsIn}
      isQuiet={(row) => row.IsHidden}
      columns={[
        { id: "last", head: "LastName", kind: "show", show: (row) => row.LName },
        { id: "first", head: "FirstName", kind: "show", show: (row) => row.FName },
        { id: "middle", head: "MI", kind: "show", isExtra: "wide", show: (row) => row.MName.slice(0, 1).toUpperCase() },
        { id: "title", head: "Title", kind: "show", isExtra: true, show: (row) => row.Title },
        { id: "specialty", head: "Specialty", kind: "show", isExtra: true, show: specialtyOf },
        {
          id: "business",
          head: "Business Name",
          kind: "show",
          show: (row) => row.BusinessName,
          below: (row) => row.BusinessName,
        },
        { id: "note", head: "Note", kind: "show", isExtra: "wide", show: (row) => row.Note },
        {
          id: "marks",
          head: "Marks",
          kind: "show",
          show: (row) => (
            <span className={styles.marks}>
              {row.PatNum && <Mark kind="accent">Patient</Mark>}
              {row.IsPreferred && <Mark>Preferred</Mark>}
              {row.IsHidden && <Mark>Hidden</Mark>}
            </span>
          ),
        },
      ]}
      sieve={sieve}
      remove={remove}
      removeText={removeText}
      panelOf={(row, removeAsked) => {
        if (!shared) return null;
        const all = { ...shared, onClose: close };
        if (row) return <ReferralPanel {...all} number={row.ReferralNum} remove={removeAsked} />;
        return (
          <NewReferral
            referrals={referrals}
            onOld={(old) =>
              void open(
                <ReferralPanel key={old.ReferralNum} {...all} number={old.ReferralNum} remove={() => remove(old)} />,
              )
            }
            onNew={(first) => void open(<ReferralPanel key="new" {...all} first={first} />)}
            onClose={close}
          />
        );
      }}
    />
  );
}
