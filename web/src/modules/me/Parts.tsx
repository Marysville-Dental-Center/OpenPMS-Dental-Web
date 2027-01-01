// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts of My settings: who one is here, chart, logging off, mail, tasks, commlogs, dictation, the PIN for the shared devices, and keys.
import { useState } from "react";
import { useClinics } from "../../app/clinics";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { Link } from "../../app/Link";
import { useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useAddressBlocked } from "../../app/ownAddress";
import { useOpenPanel } from "../../app/panels";
import { lettersOf } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { isInDoubt, useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { shortDate, timeText } from "../../ui/dates";
import { ChoiceField, RadioField, SwitchField } from "../../ui/Field";
import { useActiveKeys } from "../../ui/keys";
import { Loading } from "../../ui/States";
import styles from "./Me.module.css";
import { beforeLogOff } from "./plan";
import { type Kind, useDictationOwn, useOwn } from "./settings";

/** The server may write a time as that of the practice or as UTC. */
function useWhen(): (time: string | null | undefined) => string {
  const inPractice = useInPractice();
  return (time) => {
    if (!time) return "";
    const { day, minutes } = inPractice(time);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
}

// ---- Me -------------------------------------------------------------------------------------------------------------------------------

export function Who() {
  const { session } = useSession();
  const { UserNum, UserName } = session.User;
  const me = useApi("getAuthMe", {});
  const { lists, error, refetch } = useLists(
    "Userods",
    "UserGroups",
    "Employees",
    "Providers",
    "Clinics",
    "Prefs",
    "AlertCategories",
  );
  const user = lists?.Userods.find((one) => one.UserNum === UserNum);
  const inbox = useApi(
    "getTaskList",
    { Path: { TaskListNum: user?.TaskListInBox ?? 0 } },
    { isOn: Boolean(user?.TaskListInBox), old: { types: ["tasklist.*"] } },
  );
  const clinics = useClinics(lists);
  const subscribed = useApi("listAlertSubs", { Query: { UserNum, Limit: 1000 } }, { old: { types: ["alertsub.*"] } });
  // One may have the same kind for several clinics.
  const kinds = new Set(subscribed.data?.data.Items.map(({ AlertCategoryNum }) => AlertCategoryNum));
  if (!lists || !me.data) {
    const trouble = error ?? me.error;
    return trouble ? (
      <NotRead
        error={trouble}
        onRetry={() => {
          refetch();
          void me.refetch();
        }}
      />
    ) : (
      <Loading />
    );
  }
  const { User } = me.data.data;
  const groups = lists.UserGroups.filter((one) => User?.UserGroupNums?.includes(one.UserGroupNum)).map(
    (one) => one.Description,
  );
  const employee = lists.Employees.find((one) => one.EmployeeNum === user?.EmployeeNum);
  const own = clinics?.isRestricted ? clinics.shown.map(({ Abbr }) => Abbr).join(", ") : "All";
  return (
    <>
      <Card title="What the practice set for you">
        <Facts
          facts={[
            { name: "User", value: UserName },
            { name: "Letters in the header", value: lettersOf(UserName) },
            { name: "User groups", value: groups.join(", ") },
            { name: "Employee", value: employee && `${employee.FName} ${employee.LName}`.trim() },
            { name: "Provider", value: lists.Providers.find((one) => one.ProvNum === user?.ProvNum)?.Abbr },
            ...(clinics?.isOn ? [{ name: "Clinics", value: own }] : []),
            { name: "Task inbox", value: inbox.data?.data.Descript },
            ...(subscribed.data
              ? [
                  {
                    name: "Alerts",
                    value:
                      lists.AlertCategories.filter((one) => kinds.has(one.AlertCategoryNum))
                        .map((one) => one.Description)
                        .join(", ") || "Only those addressed to you",
                  },
                ]
              : []),
          ]}
        />
        <p className={styles.quiet}>To change these, ask somebody who may open Setup, Security.</p>
      </Card>
      <Card title="Password">
        <p>
          It is the one of Windows. Change it there, with Ctrl Alt Delete and “Change a password”. It then counts here
          too.
        </p>
      </Card>
    </>
  );
}

// ---- Chart and logging off ----------------------------------------------------------------------------------------------------------------

/** What a row says by being there, whatever stands in it. `isNo`: then it says no, and the switch is on without it. */
const Present = ({ kind, label, hint, isNo = false }: { kind: Kind; label: string; hint?: string; isNo?: boolean }) => {
  const { stored, set, isKnown } = useOwn();
  return (
    <SwitchField
      label={label}
      hint={hint}
      checked={(stored(kind) !== undefined) !== isNo}
      why={isKnown ? undefined : "It is being read."}
      onChange={(next) => void set(kind, next !== isNo ? "" : null)}
    />
  );
};

/** "1" or "0", and where nobody has chosen `usual`. */
const Flag = ({ kind, label, hint, usual }: { kind: Kind; label: string; hint?: string; usual: boolean }) => {
  const { stored, set, isKnown } = useOwn();
  const value = stored(kind);
  return (
    <SwitchField
      label={label}
      hint={hint}
      checked={value === undefined ? usual : value === "1"}
      why={isKnown ? undefined : "It is being read."}
      onChange={(next) => void set(kind, next ? "1" : "0")}
    />
  );
};

export const Chart = () => (
  <Card title="Chart">
    <Present
      kind="ToothChartUsesDiffColorByProv"
      label="Show my own procedures in another color on the tooth chart"
      hint="For somebody who is a provider"
    />
  </Card>
);

export function LoggingOff() {
  const { session } = useSession();
  const { stored } = useOwn();
  const minutes = stored("LogOffTimerOverride");
  return (
    <Card title="Logging off">
      <Present
        kind="SuppressLogOffMessage"
        {...beforeLogOff}
        hint="In the Windows app. Here nobody is asked, unless something isn't saved."
      />
      <p className={styles.quiet}>
        {session.IdleMinutes === null
          ? "On this computer nobody is logged off after a time without use."
          : `On this computer you are logged off after ${session.IdleMinutes} minutes without use. The practice sets this.`}
        {minutes ? ` For you it has set ${minutes} minutes.` : ""}
      </p>
    </Card>
  );
}

export function Keys() {
  const active = useActiveKeys();
  return (
    <Card title="Keys on every page">
      <dl className={styles.keys}>
        {active.map((binding) => (
          <div key={binding.keys} style={{ display: "contents" }}>
            <dt>
              <kbd>{binding.keys}</kbd>
            </dt>
            <dd>{binding.does}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.quiet}>A question mark on any page shows the keys of that page too.</p>
    </Card>
  );
}

// ---- E-mail -----------------------------------------------------------------------------------------------------------------------------

const states = {
  None: "No password or sign-in is stored.",
  Stored: "",
  NeedsSignIn: "The mail service refused it. Sign in again.",
};

export function Mail() {
  const when = useWhen();
  const { UserNum } = useSession().session.User;
  const openPanel = useOpenPanel();
  const blockedAt = useAddressBlocked();
  const { data, error, refetch } = useApi(
    "listEmailAddresses",
    { Query: { UserNum } },
    { old: { types: ["emailaddress.*"] } },
  );
  if (!data) return error ? <NotRead error={error} onRetry={() => void refetch()} /> : <Loading />;
  const [own] = data.data.Items;
  const blocked = blockedAt(own ?? { UserNum });
  const isShut = Boolean(blocked.needs || blocked.why);
  return (
    <Card
      title="Your own address"
      actions={
        <Button
          {...(!own && blocked)}
          onPress={() =>
            void openPanel("email-address", own ? { EmailAddressNum: own.EmailAddressNum ?? 0 } : { UserNum })
          }
        >
          {!own ? "Add" : isShut ? "Open" : "Edit"}
        </Button>
      }
    >
      {own ? (
        <>
          {own.CredentialState && own.CredentialState !== "Stored" && (
            <Bar kind="warning">{states[own.CredentialState]}</Bar>
          )}
          <Facts
            facts={[
              { name: "Address", value: own.SenderAddress || own.EmailUsername },
              { name: "Signed in as", value: own.SignedInAs },
              { name: "Downloaded", value: own.CanReceive ? "Yes: into the inbox, where only you see it" : "No" },
              { name: "Last download", value: when(own.LastReceivedAt) },
            ]}
          />
          {isShut && (
            <p className={styles.quiet}>
              The practice or a clinic sends from this address too, so it is changed in Setup, Manage, E-mail.
            </p>
          )}
        </>
      ) : (
        <p>You have none. Mail then goes out from the practice's address.</p>
      )}
    </Card>
  );
}

// ---- Tasks and commlogs -----------------------------------------------------------------------------------------------------------------

export function Tasks() {
  const { UserNum } = useSession().session.User;
  const subscribed = useApi("listTaskSubscriptions", { Query: { UserNum, Limit: 1000 } }).data?.data.Items;
  const { all } = useOwn();
  const lists = new Set(subscribed?.flatMap(({ TaskListNum }) => TaskListNum || []));
  const blocked = all("TaskListBlock").filter(({ ValueString }) => ValueString === "1").length;
  return (
    <Card
      title="Tasks"
      actions={
        <Link to="/tasks" className={styles.entry}>
          Open Tasks
        </Link>
      }
    >
      <Flag kind="TaskCollapse" label="Show tasks collapsed at first" usual={false} />
      <Flag kind="TaskBlockedMakeSound" label="Play the sound also for popups that I have blocked" usual={false} />
      <p>
        {subscribed && `${popupsText(lists.size, blocked)} `}
        Which lists pop up is in Tasks: a list's Subscribe, and Manage Blocks.
      </p>
    </Card>
  );
}
/** "Popups come from 4 lists, 1 is blocked." */
const popupsText = (lists: number, blocked: number): string => {
  const from = lists === 0 ? "Popups come from no list" : `Popups come from ${lists} ${lists === 1 ? "list" : "lists"}`;
  return `${from}${blocked === 0 ? "" : `, ${blocked} ${blocked === 1 ? "is" : "are"} blocked`}.`;
};

export const Commlogs = () => (
  <Card title="When a commlog stays open for the next one">
    <Flag
      kind="CommlogPersistUpdateDateTimeWithNewPatient"
      label="Set Date / Time to now when the patient changes"
      usual
    />
    <Flag kind="CommlogPersistClearEndDate" label="Clear End" hint="After a commlog is made." usual />
    <Flag kind="CommlogPersistClearNote" label="Clear Note" hint="After a commlog is made." usual />
  </Card>
);

// ---- Dictation --------------------------------------------------------------------------------------------------------------------------

const views = [
  { value: "AsDictated", text: "As Dictated" },
  { value: "Summary", text: "Summary" },
  { value: "FilledTemplate", text: "Filled Template" },
] as const;
type View = (typeof views)[number]["value"];

export function Dictation() {
  const { value, set, isKnown, error, refetch } = useDictationOwn();
  if (!isKnown) return error ? <NotRead error={error} onRetry={refetch} /> : <Loading />;
  const view = value("DictationShowFirst");
  return (
    <Card title="Dictation">
      <RadioField
        label="How you dictate"
        value={value("DictationHoldToTalk") === "1" ? "1" : "0"}
        choices={[
          { value: "0", text: "Press Dictate to start, and again to stop" },
          { value: "1", text: "Hold it while I speak" },
        ]}
        onChange={(next) => void set("DictationHoldToTalk", next)}
      />
      <ChoiceField<View>
        label="Show first"
        value={views.find((one) => one.value === view)?.value ?? "AsDictated"}
        choices={views}
        onChange={(next) => void set("DictationShowFirst", next)}
      />
      <p className={styles.quiet}>
        Both count in the Windows app, on every computer. Here one press starts and another one stops.
      </p>
    </Card>
  );
}

// ---- The PIN ----------------------------------------------------------------------------------------------------------------------------

/** The new one is only in this part of the page, and gone when somebody leaves it: in no address, no browser storage and no log. */
export function Pin() {
  const when = useWhen();
  const answer = useApi("getFrontdeskPinMe", {}, { old: { types: ["frontdesk.*"] } });
  const { save, isSaving } = useSave("assignFrontdeskPinMe", {
    record: "the new PIN",
    words: { done: "made", again: "Ask again" },
  });
  const ask = useAsk();
  const [pin, setPin] = useState("");
  const [trouble, setTrouble] = useState("");
  const state = answer.data?.data;
  if (!state)
    return answer.error ? <NotRead error={answer.error} onRetry={() => void answer.refetch()} /> : <Loading />;
  const renew = async () => {
    if (
      state.HasPin &&
      !(await ask({
        title: "Get a new PIN?",
        text: "Your current PIN stops working at once, and your sessions on the shared devices end.",
        yes: "Get a new PIN",
      }))
    )
      return;
    setTrouble("");
    const made = await save({});
    void answer.refetch();
    if (made.ok) return setPin(made.data.Pin);
    const { title, text } = troubleOf(made.error);
    setTrouble(
      isInDoubt(made.error)
        ? "The answer was lost. There may be a new PIN that nobody has seen, and then the old one no longer works. If so, get another one."
        : [title, text].filter(Boolean).join(". "),
    );
  };
  return (
    <Card title="PIN for the shared devices">
      {pin ? (
        <div className={styles.stack} role="status">
          <p>Your new PIN for the shared devices:</p>
          <p className={styles.pin}>{pin.replace(/^(\d{3})(\d{3})$/, "$1 $2")}</p>
          <p>Memorize this PIN now. It will not be shown again, and Open PMS does not keep it.</p>
          <Button kind="primary" onPress={() => setPin("")}>
            I have memorized it
          </Button>
        </div>
      ) : (
        <div className={styles.stack}>
          {trouble && <Bar kind="danger">{trouble}</Bar>}
          <p>
            {state.HasPin
              ? `You have a PIN${state.DateTimeSet ? `, since ${when(state.DateTimeSet)}` : ""}.`
              : "You have no PIN yet."}
          </p>
          <p className={styles.quiet}>
            The server makes it; nobody chooses it. It works on every shared device of the practice, and is shown once.
          </p>
          <Button kind="primary" busy={isSaving} onPress={() => void renew()}>
            Get a new PIN
          </Button>
        </div>
      )}
    </Card>
  );
}
