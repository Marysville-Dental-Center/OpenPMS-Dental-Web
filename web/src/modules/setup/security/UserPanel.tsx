// SPDX-License-Identifier: AGPL-3.0-or-later
// One user (FormUserEdit.cs). Passwords aren't here: staff sign in with their Windows account.

import { useState } from "react";
import { useClinics } from "../../../app/clinics";
import { prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { Segments } from "../../../ui/Segments";
import { faultText, useConfirming, useListsAgain } from "../asking";
import { Opened } from "../Opened";
import { type FieldOf, RecordPanel } from "../RecordPanel";
import { Given } from "./Given";
import { isLastAdmin } from "./lastAdmin";
import styles from "./Security.module.css";
import type { UserLists } from "./Users";
import {
  allClinics,
  type Draft,
  domainOf,
  draftOf,
  employeeName,
  faultOf,
  lastAdminWords,
  noClinic,
  opensClinics,
  providerName,
  requestOf,
  swiped,
  type Whole,
} from "./user";

interface Props {
  user: UserLists["Userods"][number] | undefined;
  lists: UserLists;
  isAdmin: boolean;
  onClose: () => void;
}

export function UserPanel(props: Props) {
  const { user, onClose } = props;
  if (!user) return <Form {...props} whole={undefined} etag={null} />;
  return (
    <Opened name="getUserodWhole" inputs={{ Path: { UserNum: user.UserNum } }} title="User Edit" onClose={onClose}>
      {(whole, etag) => <Form {...props} whole={whole} etag={etag} />}
    </Opened>
  );
}

type Part = "user" | "clinics" | "alerts" | "given";
const questions = {
  erx_ids_in_use: (detail: string) =>
    `${detail || "Another user has one of these DoseSpot User IDs."} Continue takes them from all other users, and only this user has them.`,
  acts_for_client: (detail: string) =>
    `A program works as this user. When the user is hidden, that program can't work any more. ${detail}`.trim(),
};

/** One box for each: groups, clinics, alerts. */
function Ticks({
  title,
  hint,
  rows,
  chosen,
  why,
  onChange,
}: {
  title: string;
  hint?: string | undefined;
  rows: readonly { value: number; text: string }[];
  chosen: readonly number[];
  why?: string | undefined;
  onChange: (chosen: readonly number[]) => void;
}) {
  return (
    <fieldset className={styles.ticks}>
      <legend>{title}</legend>
      {(why ?? hint) && <p className={styles.hint}>{why ?? hint}</p>}
      {rows.map(({ value, text }) => (
        <CheckField
          key={value}
          label={text}
          checked={chosen.includes(value)}
          readOnly={why !== undefined}
          onChange={(isOn) => onChange(isOn ? [...chosen, value] : chosen.filter((one) => one !== value))}
        />
      ))}
    </fieldset>
  );
}

function Form({
  user,
  whole,
  etag,
  lists,
  isAdmin,
  onClose,
}: Props & { whole: Whole | undefined; etag: string | null }) {
  const [part, setPart] = useState<Part>("user");
  const { save, isSaving } = useSave("saveUserod");
  const unlock = useSave("unlockUserod");
  const confirming = useConfirming();
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const pref = (name: string) => prefOf(lists.Prefs, name);
  const hasClinics = pref("EasyNoClinics") === "0";
  const defaultGroup = Number(pref("DefaultUserGroup"));
  const [first] = useState(() => draftOf(whole, defaultGroup));
  const own = useClinics(lists);
  /** Whoever adds users without being an administrator gives only clinics of their own. */
  const mayGive = (clinic: number) => whole !== undefined || isAdmin || (own?.may(clinic) ?? false);
  // every clinic: an administrator gives any.
  const clinics = lists.Clinics.filter(
    (one) =>
      (!one.IsHidden && mayGive(one.ClinicNum)) ||
      one.ClinicNum === first.clinic ||
      first.clinics.includes(one.ClinicNum) ||
      first.alertClinics.includes(one.ClinicNum),
  ).map((one) => ({ value: one.ClinicNum, text: one.IsHidden ? `${one.Abbr} (hidden)` : one.Abbr }));
  const domain = domainOf(whole?.Userod.DomainUser) || pref("DomainObjectGuid");
  const practiceLogOff = Number(pref("SecurityLogOffAfterMinutes"));

  const hasAdmin = (groups: readonly number[]) =>
    lists.GroupPermissions.some(
      ({ PermType, UserGroupNum }) =>
        PermType === "SecurityAdmin" && UserGroupNum !== null && groups.includes(UserGroupNum),
    );
  const store = async (draft: Draft): Promise<string | null | undefined> => {
    if (
      hasClinics &&
      opensClinics(draft, whole) &&
      !(await ask({
        title: "Every clinic?",
        text: "This user was restricted to clinics. With no clinic chosen the user sees every clinic. Continue?",
        yes: "Continue",
        isCareful: true,
      }))
    )
      return undefined;
    const wasIn = !first.isHidden && first.account !== "" && hasAdmin(first.groups);
    if (user && wasIn && (draft.isHidden || !draft.account.trim() || !hasAdmin(draft.groups))) {
      try {
        const isLast = await isLastAdmin(lists, user.UserNum ?? 0);
        const question = { title: "Go on all the same?", text: lastAdminWords, yes: "Go on", isDanger: true };
        if (isLast && !(await ask({ ...question, isCareful: true }))) return undefined;
      } catch (error) {
        return faultText(error);
      }
    }
    const Body = requestOf(draft, first, whole, { hasClinics, domain });
    const saved = await confirming(
      (Confirm) =>
        save(
          {
            Body: {
              ...Body,
              ...(Confirm.length > 0 && { Confirm: Confirm as ("erx_ids_in_use" | "acts_for_client")[] }),
            },
          },
          { etag },
        ),
      questions,
    );
    if (!saved) return undefined;
    if (!saved.ok) return faultText(saved.error);
    again("Userods", "UserGroupAttaches", "UserClinics", "UserOdPrefs");
    const kept = saved.data.KeptClinicNums;
    if (kept.length > 0) {
      // every clinic: the names of those that stay.
      const names = lists.Clinics.filter((one) => kept.includes(one.ClinicNum)).map(({ Abbr }) => Abbr);
      tell({
        kind: "warning",
        text: `The user keeps these clinics, which are hidden: ${names.join(", ")}. To take them away, show them in Clinics first.`,
      });
    }
    if (draft.logOff !== first.logOff && draft.logOff && pref("SecurityLogOffAllowUserOverride") !== "1")
      tell({
        kind: "warning",
        text: "User logoff overrides will not take effect until the Global Security setting “Allow user override for automatic logoff” is on.",
      });
    if (!draft.isHidden && !draft.account.trim())
      tell({
        kind: "warning",
        text: "This user is saved, but has no Windows account yet and cannot sign in, not with a badge either, until one is linked: Domain User in this panel.",
      });
    return null;
  };
  const clear = async () => {
    if (!user) return;
    const text =
      "Users can become locked when invalid credentials have been entered several times in a row. Unlock this user so that more log in attempts can be made?";
    if (!(await ask({ title: "Unlock Account", text, yes: "Unlock" }))) return;
    const saved = await unlock.save({ Path: { UserNum: user.UserNum }, Body: {} });
    tell(
      saved.ok ? { kind: "done", text: "User has been unlocked." } : { kind: "danger", text: faultText(saved.error) },
    );
  };

  const people = (draft: Draft): FieldOf<Draft>[] => [
    { kind: "text", name: "name", label: "Name", required: true },
    {
      kind: "text",
      name: "account",
      label: "Domain User",
      hint: "The name of the Windows account, without the domain",
    },
    {
      kind: "record",
      name: "employee",
      label: "Employee (for timecards)",
      choices: lists.Employees.filter((one) => !one.IsHidden || one.EmployeeNum === first.employee).map((one) => ({
        value: one.EmployeeNum,
        text: employeeName(lists, one.EmployeeNum),
      })),
    },
    {
      kind: "record",
      name: "provider",
      label: "Provider",
      hint: isAdmin ? undefined : "Only a user with Security Admin can choose a provider for a new user.",
      choices: lists.Providers.filter((one) => isAdmin && (!one.IsHidden || one.ProvNum === first.provider)).map(
        (one) => ({
          value: one.ProvNum,
          text: providerName(lists, one.ProvNum),
        }),
      ),
    },
    {
      kind: "own",
      label: "numbers",
      show: (_, set) => (
        <div className={styles.beside}>
          <TextField
            label="Badge ID"
            value={draft.badge}
            hint={
              whole?.HasBadge
                ? "There is one; its number isn't shown. Blank keeps it. Security Badges takes it away."
                : "Swipe the card, or type its number"
            }
            onChange={(badge) => set({ badge: swiped(draft.badge, badge) })}
          />
          <TextField
            label="Automatic logoff time in minutes"
            inputMode="numeric"
            value={draft.logOff}
            hint={practiceLogOff ? `0 is never, blank is the practice's ${practiceLogOff}` : "0 or blank is never"}
            onChange={(logOff) => set({ logOff })}
          />
        </div>
      ),
    },
    {
      kind: "own",
      label: "groups",
      show: (_, set) => (
        <Ticks
          title="User Group(s)"
          // Those of the Central Manager are given in its own tool.
          rows={lists.UserGroups.filter(
            (one) => !one.IsFromCentralManager || first.groups.includes(one.UserGroupNum),
          ).map((one) => ({ value: one.UserGroupNum, text: one.Description }))}
          chosen={draft.groups}
          onChange={(groups) => set({ groups })}
        />
      ),
    },
    {
      kind: "own",
      label: "erx",
      show: (_, set) => (
        <fieldset className={styles.ticks}>
          <legend>DoseSpot User ID</legend>
          <div className={styles.beside}>
            {[{ value: 0, text: hasClinics ? "Default" : "DoseSpot User ID" }, ...(hasClinics ? clinics : [])].map(
              ({ value, text }) => (
                <TextField
                  key={value}
                  label={text}
                  value={draft.erx[String(value)] ?? ""}
                  onChange={(next) => set({ erx: { ...draft.erx, [String(value)]: next } })}
                />
              ),
            )}
          </div>
        </fieldset>
      ),
    },
    { kind: "switch", name: "isHidden", label: "Is Hidden", hint: "A hidden user can't sign in" },
  ];
  const ofClinics = (draft: Draft): FieldOf<Draft>[] => [
    {
      kind: "own",
      label: "default",
      show: (_, set) => (
        <ChoiceField
          label="User Default Clinic"
          value={draft.clinic ?? 0}
          choices={[{ value: 0, text: "All" }, ...clinics]}
          // All is for a user who isn't restricted to any.
          onChange={(next) => set(next === 0 ? { clinic: null, clinics: [] } : { clinic: next })}
        />
      ),
    },
    {
      kind: "own",
      label: "restricted",
      show: (_, set) => (
        <Ticks
          title="Restrict user to these clinics"
          hint="None: the user sees every clinic"
          rows={clinics}
          chosen={draft.clinics}
          why={draft.clinic ? undefined : "For a user whose default clinic isn't All"}
          onChange={(next) => set({ clinics: next })}
        />
      ),
    },
  ];
  const ofAlerts = (draft: Draft): FieldOf<Draft>[] => [
    {
      kind: "own",
      label: "alerts",
      show: (_, set) => (
        <>
          <Ticks
            title="User subscribes to these alerts"
            rows={lists.AlertCategories.map((one) => ({ value: one.AlertCategoryNum, text: one.Description }))}
            chosen={draft.alerts}
            onChange={(alerts) => set({ alerts })}
          />
          {hasClinics && (
            <Ticks
              title="Of these clinics"
              rows={[{ value: allClinics, text: "All" }, { value: noClinic, text: "Headquarters" }, ...clinics]}
              chosen={draft.alertClinics}
              onChange={(next) =>
                // All takes the place of each one, and each one that of all.
                set({
                  alertClinics: next.at(-1) === allClinics ? [allClinics] : next.filter((one) => one !== allClinics),
                })
              }
            />
          )}
        </>
      ),
    },
  ];
  const ofGroups = (draft: Draft): FieldOf<Draft>[] => [
    { kind: "own", label: "given", show: () => <Given grants={lists.GroupPermissions} groups={draft.groups} /> },
  ];
  const parts: readonly { value: Part; text: string }[] = [
    { value: "user", text: "User" },
    ...(hasClinics ? [{ value: "clinics" as const, text: "Clinics" }] : []),
    { value: "alerts", text: "Alert Subs" },
    { value: "given", text: "Permissions" },
  ];
  return (
    <RecordPanel
      title={user ? "User Edit" : "Add User"}
      about={user && `User ID ${user.UserNum}`}
      first={first}
      faultOf={(draft) =>
        faultOf(draft, { isNew: !user, hasClinics, isAdmin, defaultGroup, isRestricted: own?.isRestricted ?? false })
      }
      onSave={store}
      isSaving={isSaving}
      onClose={onClose}
      fields={(draft) => [
        {
          kind: "own",
          label: "parts",
          show: () => <Segments label="Part" value={part} segments={parts} onChange={setPart} />,
        },
        ...{ user: people, clinics: ofClinics, alerts: ofAlerts, given: ofGroups }[part](draft),
      ]}
      buttons={() =>
        user && (
          <Button busy={unlock.isSaving} onPress={() => void clear()}>
            Unlock Account
          </Button>
        )
      }
    />
  );
}
