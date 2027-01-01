// SPDX-License-Identifier: AGPL-3.0-or-later
// QuickBooks Online Setup: the keys of the practice's own app at Intuit, Connect and Disconnect, and the accounts and classes that may be chosen for a
// deposit (FormQuickBooksOnlineSetup with .Routed). The server talks to Intuit. A person signs in on Intuit's own page, in a tab of its own, and brings
// back the address at which it ended.
import { useEffect, useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { type AtIntuit, codeOf, quickBooksWords, readAtIntuit, writeAtIntuit } from "../../../app/quickBooksOnline";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { useWhen } from "../alerts/useAlerts";
import styles from "./Accounting.module.css";
import { type Environment, isIntuitPage, portFault, readSentBack, redirectFault } from "./quickBooks";

type Whole = Schemas["ProgramWhole"];
type Connection = Schemas["QuickBooksOnlineConnection"];
type Lists = Schemas["QuickBooksOnlineLists"];
const title = "QuickBooks Online Setup";

export function QuickBooksPanel({ onClose }: { onClose: () => void }) {
  const { lists, error: noLists, refetch } = useLists("Programs", "Prefs");
  const program = lists?.Programs.find(({ ProgName }) => ProgName === "QuickBooksOnline");
  const ProgramNum = program?.ProgramNum ?? 0;
  const whole = useApi("getProgramWhole", { Path: { ProgramNum } }, { isOn: ProgramNum > 0 });
  const connection = useApi("getQuickBooksOnline", {});
  const isElsewhere = codeOf(connection.error) === "not_by_server";
  const error = noLists ?? whole.error ?? (isElsewhere ? null : connection.error);
  if (whole.data && lists && (connection.data || isElsewhere))
    return (
      <Setup
        stored={whole.data.data}
        etag={whole.data.etag}
        connection={connection.data?.data ?? null}
        isDepositSoftware={lists.Prefs.some((one) => one.PrefName === "AccountingSoftware" && one.ValueString === "2")}
        readAgain={async () => void (await Promise.all([whole.refetch(), connection.refetch()]))}
        onClose={onClose}
      />
    );
  return (
    <Panel title={title} onClose={onClose}>
      {error ? (
        <Failed
          title="It can't be read"
          onRetry={() => {
            refetch();
            void whole.refetch();
            void connection.refetch();
          }}
        >
          <p>{quickBooksWords(error)}</p>
        </Failed>
      ) : lists && !program ? (
        <p>This practice's database has no program link for QuickBooks Online.</p>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

interface Draft {
  Enabled: boolean;
  environment: Environment;
  clientId: string;
  /** `null`: the stored one stays. */
  secret: string | null;
  redirect: string;
  port: string;
  deposits: readonly AtIntuit[];
  income: readonly AtIntuit[];
  classes: readonly AtIntuit[];
}
const settingIn = ({ Properties = [] }: Whole, name: string) =>
  Properties.find((one) => one.PropertyDesc === name && !one.ClinicNum);
const valueIn = (whole: Whole, name: string) => settingIn(whole, name)?.Value ?? "";
const draftOf = (whole: Whole): Draft => ({
  Enabled: whole.Enabled ?? false,
  environment: valueIn(whole, "Environment").trim().toLowerCase() === "sandbox" ? "Sandbox" : "Production",
  clientId: valueIn(whole, "Client ID"),
  secret: null,
  redirect: valueIn(whole, "Redirect URI"),
  port: valueIn(whole, "Relay Port"),
  deposits: readAtIntuit(valueIn(whole, "Deposit Accounts")),
  income: readAtIntuit(valueIn(whole, "Income Accounts")),
  classes: readAtIntuit(valueIn(whole, "Class Refs")),
});
const settingsOf = (draft: Draft): Readonly<Record<string, string>> => ({
  Environment: draft.environment,
  "Client ID": draft.clientId.trim(),
  "Redirect URI": draft.redirect.trim(),
  "Relay Port": draft.port.trim(),
  "Deposit Accounts": writeAtIntuit(draft.deposits),
  "Income Accounts": writeAtIntuit(draft.income),
  "Class Refs": writeAtIntuit(draft.classes),
});

function Setup({
  stored,
  etag,
  connection,
  isDepositSoftware,
  readAgain,
  onClose,
}: {
  stored: Whole;
  etag: string | null;
  /** `null`: the server doesn't make these calls. */
  connection: Connection | null;
  isDepositSoftware: boolean;
  readAgain: () => Promise<void>;
  onClose: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const when = useWhen();
  const { missing } = useRights();
  const { save, isSaving } = useSave("saveProgramLink");
  const { save: start, isSaving: isStarting } = useSave("startQuickBooksOnlineSignIn");
  const { save: disconnect, isSaving: isLeaving } = useSave("disconnectQuickBooksOnline");
  // As it was when one began: another's change is refused by the version.
  const [began, setBegan] = useState({ stored, etag });
  const [draft, setDraft] = useState(() => draftOf(stored));
  const [trouble, setTrouble] = useState<string | null>(null);
  const [signIn, setSignIn] = useState<Schemas["QuickBooksOnlineSignIn"] | null>(null);
  const first = draftOf(began.stored);
  const isChanged = JSON.stringify(draft) !== JSON.stringify(first);
  useUnsaved(isChanged);
  if (!isChanged && !isSaving && etag !== began.etag) {
    setBegan({ stored, etag });
    setDraft(draftOf(stored));
  }
  const set = (change: Partial<Draft>) => {
    setDraft({ ...draft, ...change });
    setTrouble(null);
  };
  const isConnected = connection?.State === "Connected";
  const hasConnection = isConnected || connection?.State === "NeedsReconnect";
  const hasSecret = settingIn(began.stored, "Client Secret")?.IsSet ?? false;
  const edit = missing("AccountingEdit");

  // Asked once when the connection is there: Intuit counts such reads.
  const [offered, setOffered] = useState<Lists | null>(null);
  const [notOffered, setNotOffered] = useState<string | null>(null);
  const asked = useRef("");
  const company = isConnected && draft.Enabled ? `${connection.Environment} ${connection.CompanyName ?? ""}` : "";
  useEffect(() => {
    if (!company || asked.current === company) return;
    asked.current = company;
    read("getQuickBooksOnlineLists", {}).then(
      ({ data }) => {
        setOffered(data);
        setNotOffered(null);
      },
      (error: unknown) => setNotOffered(quickBooksWords(error)),
    );
  }, [company]);

  const faultOf = (isForConnect: boolean): string | null => {
    if (isForConnect && !draft.clientId.trim()) return "Enter the Client ID of your Intuit app.";
    if (isForConnect && !(draft.secret === null ? hasSecret : draft.secret.trim()))
      return "Enter the Client Secret of your Intuit app.";
    return (
      (isForConnect || draft.redirect.trim() ? redirectFault(draft.environment, draft.redirect) : null) ??
      portFault(draft.port)
    );
  };
  const leave = async (): Promise<boolean> => {
    const saved = await disconnect({});
    if (!saved.ok) {
      setTrouble(quickBooksWords(saved.error));
      return false;
    }
    setOffered(null);
    asked.current = "";
    if (!saved.data.IsRevoked)
      tell({
        kind: "warning",
        text: "QuickBooks Online is disconnected here. Intuit did not confirm it: if the app is still listed in QuickBooks Online under Apps, disconnect it there, too.",
      });
    return true;
  };
  /** What was renamed at Intuit is stored by its new name (FormQuickBooksOnlineSetup.FillListBoxesWithAccounts). */
  const renamed = (now: Draft): Draft => {
    const by = (all: readonly AtIntuit[], there: Lists["DepositAccounts"] = []) =>
      all.map((one) => {
        const found = there.find(({ ID, IsStorable }) => ID === one.id && IsStorable);
        return found ? { ...one, name: found.Name } : one;
      });
    return {
      ...now,
      deposits: by(now.deposits, offered?.DepositAccounts),
      income: by(now.income, offered?.IncomeAccounts),
      classes: by(now.classes, offered?.Classes),
    };
  };
  /** `null`: it isn't saved, and why was said. */
  const store = async (): Promise<Whole | null> => {
    const [before, now] = [settingsOf(first), settingsOf(renamed(draft))];
    const isOtherKey = now.Environment !== before.Environment || now["Client ID"] !== before["Client ID"];
    let version = began.etag;
    if (isOtherKey && hasConnection) {
      const text =
        "Changing the environment or client ID disconnects the current QuickBooks Online connection. Continue?";
      if (!(await ask({ title: "Disconnect?", text, yes: "Continue", isCareful: true })) || !(await leave()))
        return null;
      // The connection was part of the link, so its version is another one now.
      version = (await read("getProgramWhole", { Path: { ProgramNum: stored.ProgramNum ?? 0 } })).etag;
    }
    const isNew = draft.Enabled && !first.Enabled;
    const isForDeposits =
      isNew &&
      !isDepositSoftware &&
      (await ask({
        title: "Use it for deposits?",
        text: "You have enabled QuickBooks Online. Would you like to set it as your Deposit Software?",
        yes: "Yes",
        no: "No",
      }));
    const Properties = Object.entries(now).flatMap(([PropertyDesc, Value]) =>
      Value === before[PropertyDesc] ? [] : [{ PropertyDesc, Value }],
    );
    const saved = await save(
      {
        Body: {
          ProgramNum: stored.ProgramNum ?? 0,
          ...(draft.Enabled !== first.Enabled && { Enabled: draft.Enabled }),
          ...(Properties.length > 0 && { Properties }),
          ...(draft.secret !== null && { Secrets: [{ PropertyDesc: "Client Secret", Value: draft.secret.trim() }] }),
          ...(isForDeposits && { Preferences: { AccountingSoftware: "QuickBooksOnline" as const } }),
        },
      },
      { etag: version },
    );
    if (!saved.ok) {
      setTrouble(quickBooksWords(saved.error));
      return null;
    }
    setBegan({ stored: saved.data, etag: saved.etag });
    setDraft(draftOf(saved.data));
    return saved.data;
  };
  const connect = async () => {
    const fault = faultOf(true);
    setTrouble(fault);
    if (fault || (isChanged && !(await store()))) return;
    const begun = await start({});
    if (!begun.ok) return setTrouble(quickBooksWords(begun.error));
    if (!isIntuitPage(begun.data.AuthorizeUrl))
      return setTrouble("The server named a page that isn't Intuit's. Nothing was opened.");
    setSignIn(begun.data);
  };
  const onDisconnect = async () => {
    const isSure = await ask({
      title: "Disconnect from QuickBooks Online?",
      text: `The connection is revoked with Intuit and removed from this database.${
        isDepositSoftware
          ? " QuickBooks Online is the Deposit Software. Sending deposits stops working until you connect again."
          : ""
      }`,
      yes: "Disconnect",
      isDanger: true,
    });
    if (!isSure) return;
    setTrouble(null);
    await leave();
    await readAgain();
  };
  const onSave = async () => {
    const fault = draft.Enabled ? faultOf(false) : null;
    setTrouble(fault);
    if (fault || !(await store())) return false;
    tell({ kind: "done", text: "The setup of QuickBooks Online is saved." });
    onClose();
    return true;
  };
  const isOff = !draft.Enabled;
  const state = !connection
    ? "Not known: the server isn't set to talk to QuickBooks Online."
    : isConnected
      ? `Connected to ${connection.CompanyName || "a QuickBooks Online company"}${connection.ExpiresAt ? ` (valid until ${when(connection.ExpiresAt)})` : ""}`
      : hasConnection
        ? "Needs reconnecting"
        : "Not connected";
  return (
    <Panel
      title={title}
      isUnsaved={isChanged}
      isSaving={isSaving}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      {...(!edit.needs && !edit.why && { onSave })}
      onClose={onClose}
    >
      <div className={styles.form}>
        <CheckField
          label="Enabled"
          checked={draft.Enabled}
          readOnly={Boolean(missing("Setup").needs)}
          onChange={(Enabled) =>
            !Enabled && isDepositSoftware && first.Enabled
              ? setTrouble(
                  "You cannot disable QuickBooks Online while it is the selected Deposit Software in the Accounting window, Setup.",
                )
              : set({ Enabled })
          }
        />
        {missing("Setup").needs && (
          <p className={styles.quiet}>To switch it on or off you need the permission "Setup".</p>
        )}
        <Section title="Connection">
          <p role="status">{state}</p>
          <ChoiceField<Environment>
            label="Environment"
            value={draft.environment}
            choices={[
              { value: "Production", text: "Production" },
              { value: "Sandbox", text: "Sandbox" },
            ]}
            readOnly={isOff}
            onChange={(environment) => set({ environment })}
          />
          <TextField
            label="Client ID"
            value={draft.clientId}
            readOnly={isOff}
            onChange={(clientId) => set({ clientId })}
          />
          <TextField
            label="Client Secret"
            type="password"
            value={draft.secret ?? ""}
            hint={
              missing("ManageHighSecurityProgProperties").needs
                ? 'It needs the permission "ManageHighSecurityProgProperties".'
                : hasSecret
                  ? "One is stored. What is typed here takes its place."
                  : "None is stored yet."
            }
            readOnly={isOff || Boolean(missing("ManageHighSecurityProgProperties").needs)}
            onChange={(secret) => set({ secret: secret || null })}
          />
          <TextField
            label="Redirect URI"
            value={draft.redirect}
            hint="As it is registered for your app at Intuit."
            readOnly={isOff}
            onChange={(redirect) => set({ redirect })}
          />
          <TextField
            label="Relay Port"
            inputMode="numeric"
            value={draft.port}
            hint="Only for the Windows app. Here the address is copied."
            readOnly={isOff}
            onChange={(port) => set({ port })}
          />
          {signIn ? (
            <SignIn
              signIn={signIn}
              onDone={async () => {
                setSignIn(null);
                asked.current = "";
                await readAgain();
              }}
              onTrouble={(text) => {
                setSignIn(null);
                setTrouble(text);
              }}
              onCancel={() => setSignIn(null)}
            />
          ) : (
            <div className={styles.source}>
              <Button
                busy={isStarting}
                {...(!connection ? { why: "The server isn't set to talk to QuickBooks Online." } : edit)}
                {...(isOff && { why: "Enable it first." })}
                onPress={() => void connect()}
              >
                {isConnected ? "Reconnect..." : "Connect..."}
              </Button>
              <Button
                busy={isLeaving}
                {...edit}
                {...(!hasConnection && { why: "Nothing is connected." })}
                onPress={() => void onDisconnect()}
              >
                Disconnect
              </Button>
            </div>
          )}
        </Section>
        <Section title="Offered for a deposit">
          {notOffered && <Bar kind="warning">{`Could not load from QuickBooks Online. ${notOffered}`}</Bar>}
          <Choosing
            label="Deposit accounts"
            chosen={draft.deposits}
            offered={offered?.DepositAccounts}
            readOnly={isOff}
            onChange={(deposits) => set({ deposits })}
          />
          <Choosing
            label="Income accounts"
            chosen={draft.income}
            offered={offered?.IncomeAccounts}
            readOnly={isOff}
            onChange={(income) => set({ income })}
          />
          <Choosing
            label="Classes"
            chosen={draft.classes}
            offered={offered?.Classes}
            readOnly={isOff}
            onChange={(classes) => set({ classes })}
          />
        </Section>
      </div>
    </Panel>
  );
}

/** Intuit's page in a tab of its own, and the address that it ends at. */
function SignIn({
  signIn: { AuthorizeUrl, State, RedirectUri },
  onDone,
  onTrouble,
  onCancel,
}: {
  signIn: Schemas["QuickBooksOnlineSignIn"];
  /** Of another company than before the accounts were emptied too. */
  onDone: () => Promise<void>;
  onTrouble: (text: string) => void;
  onCancel: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const { save: complete, isSaving } = useSave("completeQuickBooksOnlineSignIn", { hasOwnRule: true });
  const { save: cancel } = useSave("cancelQuickBooksOnlineSignIn", { hasOwnRule: true });
  const [text, setText] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  const giveUp = () => void cancel({ Body: { State } });
  const finish = async () => {
    const back = readSentBack(text, State);
    if ("fault" in back) return setFault(back.fault);
    let saved = await complete({ Body: back });
    if (!saved.ok && codeOf(saved.error) === "confirm_required") {
      const name = (saved.error as { problem?: { CompanyName?: string } }).problem?.CompanyName;
      const isSure = await ask({
        title: "Another company?",
        text: `${name ? `${name}. ` : ""}This connects a different QuickBooks Online company. The saved deposit accounts, income accounts and classes belong to the previous company and will be cleared. Continue?`,
        yes: "Continue",
        isCareful: true,
      });
      if (!isSure) {
        giveUp();
        return onCancel();
      }
      saved = await complete({ Body: { ...back, Confirm: ["different_company"] } });
    }
    if (!saved.ok) return onTrouble(quickBooksWords(saved.error));
    tell({ kind: "done", text: "QuickBooks Online is connected." });
    await onDone();
  };
  return (
    <div className={styles.entries}>
      <p>
        {"1. "}
        <a href={AuthorizeUrl} target="_blank" rel="noopener noreferrer">
          Open Intuit's page
        </a>
        {" in a tab of its own, sign in there and choose the company."}
      </p>
      <p className={styles.quiet}>{`It ends at ${RedirectUri}. It doesn't matter when that page shows an error.`}</p>
      <TextField
        label="2. The address at which it ended"
        value={text}
        fault={fault}
        hint="Copy all of it from the browser's address bar."
        onChange={(next) => {
          setText(next);
          setFault(null);
        }}
      />
      <div className={styles.source}>
        <Button kind="primary" busy={isSaving} onPress={() => void finish()}>
          Finish connecting
        </Button>
        <Button
          onPress={() => {
            giveUp();
            onCancel();
          }}
        >
          Cancel the connection
        </Button>
      </div>
    </div>
  );
}

function Choosing({
  label,
  chosen,
  offered,
  readOnly,
  onChange,
}: {
  label: string;
  chosen: readonly AtIntuit[];
  /** `undefined`: it isn't known what there is. */
  offered: readonly Schemas["QuickBooksOnlineItem"][] | undefined;
  readOnly: boolean;
  onChange: (chosen: readonly AtIntuit[]) => void;
}) {
  const [fault, setFault] = useState<string | null>(null);
  // By its number, so that one which was renamed there has its new name.
  const nameOf = (one: AtIntuit) => {
    const now = offered?.find(({ ID }) => ID === one.id);
    if (now) return now.IsStorable ? now.Name : one.name;
    return offered ? `${one.name} (No longer in QBO)` : one.name;
  };
  const left = (offered ?? []).filter(({ ID }) => !chosen.some(({ id }) => id === ID));
  return (
    <div className={styles.entries}>
      <strong>{label}</strong>
      {chosen.length > 0 && (
        <ul aria-label={label}>
          {chosen.map((one) => (
            <li key={`${one.id} ${one.name}`} className={styles.source}>
              {nameOf(one)}
              {!readOnly && (
                <Button
                  kind="subtle"
                  icon="remove"
                  iconOnly
                  onPress={() => onChange(chosen.filter((other) => other !== one))}
                >
                  {`Remove ${one.name}`}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <PickField
        label={`${label}: add`}
        labelHidden
        value={null}
        none={offered ? "Add one" : "Connect to see them"}
        readOnly={readOnly || !offered}
        fault={fault}
        choices={left.map(({ ID, Name }) => ({ value: ID, text: Name }))}
        onChange={(id) => {
          const one = left.find(({ ID }) => ID === id);
          if (!one) return;
          setFault(
            one.IsStorable
              ? null
              : "Names from QuickBooks Online that contain commas or vertical bars cannot be used here.",
          );
          if (one.IsStorable)
            onChange(
              [...chosen, { id: one.ID, name: one.Name }].toSorted((a, b) => a.name.localeCompare(b.name, "en-US")),
            );
        }}
      />
    </div>
  );
}
