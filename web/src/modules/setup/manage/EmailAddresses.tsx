// SPDX-License-Identifier: AGPL-3.0-or-later
// Email Addresses (FormEmailAddresses.cs, FormEmailAddressEdit.cs, FormEmailCertRegister.cs). The server keeps the passwords and sign-ins; the
// page only hears whether there is one.
import { useQuery } from "@tanstack/react-query";
import { type ChangeEvent, useEffect, useId, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { type Lists, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { Fields, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { PickField } from "../../../ui/PickField";
import { faultText, useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { changed, type Table, useTable } from "../table";
import { base64Of } from "./bytes";
import {
  type Address,
  type AddressDraft,
  addressFault,
  draftOf,
  isUnreadOnly,
  kinds,
  receiveText,
  redirectFor,
  returned,
  signInText,
  stateText,
  stored,
  withUnread,
} from "./emailRules";
import { PreferencePage } from "./PreferencePage";
import { emailPage } from "./pages";

const table: Table<"EmailAddressNum"> = {
  lists: ["EmailAddresses"],
  key: "EmailAddressNum",
  get: "getEmailAddress",
  create: "createEmailAddress",
  update: "updateEmailAddress",
  remove: "deleteEmailAddress",
};
const defaultOf = { EmailDefaultAddressNum: "the default", EmailNotifyAddressNum: "WebMail Notify" } as const;
type Given = Lists<"EmailAddresses" | "Userods" | "Prefs" | "Clinics">;

export function Addresses() {
  const { lists, error, refetch } = useLists("EmailAddresses", "Userods", "Prefs", "Clinics");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { remove } = useTable<"EmailAddressNum", Address>(table);
  const prefs = useSave("savePreferences");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const tell = useTell();
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const userName = (user: number | null) => lists?.Userods.find(({ UserNum }) => UserNum === user)?.UserName ?? "";
  const numberOf = (name: keyof typeof defaultOf) => (lists ? Number(prefOf(lists.Prefs, name)) : 0);
  // Those of single users are only for who looks after them.
  const rows = (lists?.EmailAddresses ?? []).filter(({ UserNum }) => !UserNum || may("SecurityAdmin"));
  const edit = (row?: Address) =>
    lists &&
    void open(
      <AddressPanel
        key={row?.EmailAddressNum ?? 0}
        row={row}
        lists={lists}
        readOnly={readOnly}
        // That of the practice belongs to nobody alone.
        mayHaveUser={
          may("SecurityAdmin") &&
          (!row ||
            (row.EmailAddressNum !== numberOf("EmailDefaultAddressNum") &&
              row.EmailAddressNum !== numberOf("EmailNotifyAddressNum") &&
              !lists.Clinics.some(({ EmailAddressNum }) => EmailAddressNum === row.EmailAddressNum)))
        }
        userName={userName}
        onClose={close}
      />,
    );
  const choose = async (row: Address, name: keyof typeof defaultOf) => {
    if (!lists) return;
    const ValueOld = lists.Prefs.some(({ PrefName }) => PrefName === name) ? prefOf(lists.Prefs, name) : null;
    const Items = [{ PrefName: name, ValueString: String(row.EmailAddressNum), ValueOld }];
    said(await prefs.save({ Body: { Items } }), `${row.EmailUsername} is ${defaultOf[name]} now.`);
    again("Prefs");
  };
  const erase = async (row: Address) => {
    const used = (Object.keys(defaultOf) as (keyof typeof defaultOf)[]).find(
      (name) => numberOf(name) === row.EmailAddressNum,
    );
    const clinic = lists?.Clinics.find(({ EmailAddressNum }) => EmailAddressNum === row.EmailAddressNum);
    const why = used
      ? `It is ${defaultOf[used]}. Choose another one for it first.`
      : clinic
        ? `Cannot delete the email address because it is used by clinic ${clinic.Description}.`
        : null;
    if (why) return tell({ kind: "danger", text: why });
    const text = "Its password or sign-in is forgotten too. Its emails stay.";
    if (!(await ask({ title: `Delete ${row.EmailUsername}?`, text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(row);
    if (fault) tell({ kind: "danger", text: fault });
  };
  const forUser = (row: Address) =>
    row.UserNum ? { why: "The address of a single user can't be that of the practice." } : {};
  return (
    <>
      <ListPage
        title="Email Addresses"
        where="Setup > Manage > E-mail"
        isReady={lists !== undefined}
        error={error}
        onRetry={refetch}
        allowed={allowed}
        onAdd={() => edit()}
      >
        <EditList<Address>
          label="Email addresses"
          rows={rows}
          rowKey={({ EmailAddressNum }) => EmailAddressNum}
          nameOf={({ EmailUsername }) => EmailUsername}
          onOpen={edit}
          columns={[
            { id: "name", head: "User Name", kind: "show", show: ({ EmailUsername }) => EmailUsername },
            {
              id: "sender",
              head: "Sender Address",
              kind: "show",
              isExtra: true,
              show: ({ SenderAddress }) => SenderAddress,
            },
            { id: "user", head: "User", kind: "show", isExtra: true, show: ({ UserNum }) => userName(UserNum) },
            {
              id: "state",
              head: "State",
              kind: "show",
              show: (row) => (
                <span className={styles.line}>
                  {row.EmailAddressNum === numberOf("EmailDefaultAddressNum") && <Mark>Default</Mark>}
                  {row.EmailAddressNum === numberOf("EmailNotifyAddressNum") && <Mark>Notify</Mark>}
                  {row.CredentialState === "NeedsSignIn" && <Mark kind="danger">Refused</Mark>}
                  {row.CredentialState === "None" && <Mark kind="attention">Not signed in</Mark>}
                </span>
              ),
            },
          ]}
          menu={(row) => [
            { text: readOnly ? "Open" : "Edit", onSelect: () => edit(row) },
            {
              text: "Set Default",
              ...forUser(row),
              ...allowed,
              onSelect: () => void choose(row, "EmailDefaultAddressNum"),
            },
            {
              text: "WebMail Notify",
              ...forUser(row),
              ...allowed,
              onSelect: () => void choose(row, "EmailNotifyAddressNum"),
            },
            { text: "Delete", isDanger: true, ...allowed, onSelect: () => void erase(row) },
          ]}
        />
        {lists && rows.length === 0 && <p className={styles.quiet}>There are none yet.</p>}
      </ListPage>
      <PreferencePage page={emailPage} />
    </>
  );
}

/** Also the panel "email-address", where somebody has an address of their own. */
export function AddressPanel({
  row,
  lists,
  readOnly,
  mayHaveUser,
  forUser = null,
  hasCertificates = true,
  userName,
  onClose,
}: {
  row: Address | undefined;
  lists: Pick<Given, "EmailAddresses" | "Userods">;
  readOnly: boolean;
  /** Whether one may choose whose it is. */
  mayHaveUser: boolean;
  /** Whose a new one is. */
  forUser?: number | null;
  /** Those for encrypted mail are the practice's to look after. */
  hasCertificates?: boolean;
  userName: (user: number | null) => string;
  onClose: () => void;
}) {
  const { save, isSaving } = useTable<"EmailAddressNum", Address>(table);
  const create = useSave("createEmailAddress");
  const password = useSave("setEmailAddressPassword");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const first = { ...draftOf(row), ...(!row && { UserNum: forUser }) };
  const key = row?.EmailAddressNum ?? 0;
  const store = async (draft: AddressDraft): Promise<string | null | undefined> => {
    const body = stored(draft);
    const forgets =
      row?.CredentialState === "Stored" &&
      (body.EmailUsername !== row.EmailUsername || body.AuthenticationType !== row.AuthenticationType);
    const isNewPassword = body.AuthenticationType === "None" && draft.password !== "";
    if (forgets && !isNewPassword) {
      const text = `What is stored for ${row.EmailUsername} is forgotten then, and the address sends and receives nothing until ${body.AuthenticationType === "None" ? "it has a password" : "someone signs in"}.`;
      if (!(await ask({ title: "Change how it signs in?", text, yes: "Change it", isCareful: true }))) return undefined;
    }
    let number = key;
    if (row) {
      const changes = changed(body, stored(first));
      const isBoth = isNewPassword && Object.keys(changes).length > 0;
      // In one save: the server lets no stored password go to another server, and would refuse the address without it. The specification doesn't
      // name `Password` there yet.
      const fault = await save(row, isBoth ? ({ ...changes, Password: draft.password } as typeof changes) : changes);
      if (fault || isBoth) return fault;
    } else {
      const made = await create.save({ Body: body });
      again("EmailAddresses");
      if (!made.ok) return faultText(made.error);
      number = made.data.EmailAddressNum ?? 0;
    }
    if (body.AuthenticationType !== "None") {
      if (!row || forgets) tell({ kind: "warning", text: `Open ${body.EmailUsername} once more, and sign in there.` });
      return null;
    }
    if (!draft.password) return null;
    const sent = await password.save({ Path: { EmailAddressNum: number }, Body: { Password: draft.password } });
    again("EmailAddresses");
    if (sent.ok) return null;
    if (row) return `The password isn't stored: ${faultText(sent.error)}`;
    // The address is there by now: what is open is a new one, and would make it twice.
    tell({ kind: "danger", text: `The address is saved, but not its password: ${faultText(sent.error)}` });
    return null;
  };
  return (
    <RecordPanel<AddressDraft>
      title={row ? "Edit Email Address" : "Add Email Address"}
      about={row?.EmailUsername}
      first={first}
      readOnly={readOnly}
      isSaving={isSaving || create.isSaving || password.isSaving}
      faultOf={(draft) => addressFault(draft, row, lists.EmailAddresses, userName)}
      onSave={store}
      onClose={onClose}
      fields={({ AuthenticationType }) => {
        const hasPassword = AuthenticationType === "None";
        return [
          { kind: "text", name: "EmailUsername", label: "Username or email address", required: true },
          {
            kind: "text",
            name: "SenderAddress",
            label: "Email address of sender",
            hint: "As who gets an email sees it.",
          },
          { kind: "choice", name: "AuthenticationType", label: "Email Authentication", isWide: true, choices: kinds },
          {
            kind: "own",
            label: "User",
            isOff: !mayHaveUser,
            show: ({ UserNum }, set) => (
              <PickField
                label="User"
                hint="For the address of one user alone."
                value={UserNum}
                canBeNone
                none="None"
                readOnly={readOnly}
                choices={lists.Userods.filter((one) => !one.IsHidden || one.UserNum === UserNum).map((one) => ({
                  value: one.UserNum,
                  text: one.UserName,
                }))}
                onChange={(next) => set({ UserNum: next })}
              />
            ),
          },
          {
            kind: "own",
            label: "Password",
            isOff: !hasPassword || readOnly,
            show: ({ password: typed }, set) => (
              <TextField
                label="New password"
                type="password"
                letters={24}
                maxLength={1000}
                hint="The server keeps it, and never shows it again. Left blank, the one that is stored stays."
                value={typed}
                onChange={(next) => set({ password: next })}
              />
            ),
          },
          { kind: "text", name: "SMTPserver", label: "Outgoing SMTP Server", isOff: !hasPassword, required: true },
          {
            kind: "text",
            name: "ServerPort",
            label: "Outgoing Port",
            hint: "Usually 587. Sometimes 25 or 465.",
            letters: 6,
            isNumber: true,
            isOff: !hasPassword,
          },
          {
            kind: "text",
            name: "Pop3ServerIncoming",
            label: "Incoming POP3 Server",
            hint: "Blank: it only sends.",
            isOff: !hasPassword,
          },
          {
            kind: "text",
            name: "ServerPortIncoming",
            label: "Incoming Port",
            hint: "Usually 110. Sometimes 995.",
            letters: 6,
            isNumber: true,
            isOff: !hasPassword,
          },
          { kind: "switch", name: "UseSSL", label: "Use SSL", isOff: !hasPassword },
          {
            kind: "switch",
            name: "DownloadInbox",
            label: "Download incoming emails",
            hint: "Off when it only sends. Reading needs a sign-in that allows it.",
            isOff: hasPassword,
          },
          {
            kind: "own",
            label: "Search",
            isOff: AuthenticationType !== "Google",
            show: ({ QueryString, DownloadInbox }, set) =>
              DownloadInbox && (
                <>
                  <TextField
                    label="Inbox Search Operators for Filtering"
                    hint="Blank: in:inbox newer_than:30d"
                    maxLength={1000}
                    letters={32}
                    readOnly={readOnly}
                    value={QueryString}
                    onChange={(next) => set({ QueryString: next })}
                  />
                  <SwitchField
                    label="Get unread mail only"
                    checked={isUnreadOnly(QueryString)}
                    {...(readOnly && { why: "You may look at it only." })}
                    onChange={(isOn) => set({ QueryString: withUnread(QueryString, isOn) })}
                  />
                </>
              ),
          },
        ];
      }}
    >
      {row && !readOnly && <State row={row} isShared={!mayHaveUser && !row.UserNum} />}
      {row && !readOnly && hasCertificates && <Certificates EmailAddressNum={key} />}
    </RecordPanel>
  );
}

/** What the server has for the address as it is stored, and the sign-in at the mail service. */
function State({ row, isShared }: { row: Address; isShared: boolean }) {
  const Path = { EmailAddressNum: row.EmailAddressNum };
  const { data, refetch } = useApi("getEmailAddress", { Path }, { old: { types: ["emailaddress.*"] } });
  const start = useSave("startEmailAddressSignIn");
  const complete = useSave("completeEmailAddressSignIn");
  const out = useSave("signOutEmailAddress");
  const again = useListsAgain();
  const ask = useAsk();
  const [pending, setPending] = useState<Schemas["EmailSignIn"] | null>(null);
  const [pasted, setPasted] = useState("");
  const [said, setSaid] = useState<{ kind: "danger" | "done"; text: string } | null>(null);
  const isByCode = Boolean(pending?.UserCode);
  const { data: state } = useQuery({
    queryKey: ["signing in", Path, pending?.State],
    enabled: isByCode,
    refetchInterval: 4000,
    gcTime: 0,
    queryFn: async () => (await read("getEmailAddressSignIn", { Path })).data,
  });
  // The server waits for the code by itself, and says when it is done.
  const isOver = isByCode && state !== undefined && state.State === pending?.State && state.Status !== "Pending";
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when it is over
  useEffect(() => {
    if (isOver && state) end(state);
  }, [isOver]);
  const now = data?.data ?? row;
  const isOAuth = now.AuthenticationType !== "None";

  function end(result: Schemas["EmailSignIn"]) {
    setPending(null);
    setPasted("");
    const isGood = result.Status === "SignedIn";
    const text = signInText(result);
    const noReading = isGood && row.DownloadInbox && result.ReadAccessGranted === false;
    setSaid({
      kind: isGood && !noReading ? "done" : "danger",
      text: noReading ? `${text} Read access was not granted; this address can send but not download mail.` : text,
    });
    void refetch();
    again("EmailAddresses");
  }
  const begin = async () => {
    setSaid(null);
    const Download = row.DownloadInbox;
    const byBrowser = {
      Method: "Browser" as const,
      RedirectUri: redirectFor(now.AuthenticationType ?? "None"),
      Download,
    };
    // Microsoft may be set for a code that is typed there, which needs no way back to this page.
    const byCode =
      now.AuthenticationType === "Microsoft"
        ? await start.save({ Path, Body: { Method: "DeviceCode", Download } })
        : undefined;
    const sent = byCode?.ok ? byCode : await start.save({ Path, Body: byBrowser });
    if (!sent.ok) return setSaid({ kind: "danger", text: faultText(sent.error) });
    setPending(sent.data);
  };
  const finish = async () => {
    const found = returned(pasted);
    if (!found) return setSaid({ kind: "danger", text: "That isn't the address at which the sign-in ended." });
    if (found.State !== pending?.State)
      return setSaid({ kind: "danger", text: "That address is of another sign-in. Begin again." });
    const sent = await complete.save({ Path, Body: found });
    if (!sent.ok) return setSaid({ kind: "danger", text: faultText(sent.error) });
    end(sent.data);
  };
  const signOut = async () => {
    const text = isShared
      ? "This is a default or clinic email address. Email from it stops until someone authorizes it again."
      : "It sends and receives nothing until someone signs in again.";
    if (!(await ask({ title: "Sign out?", text, yes: "Sign out", isCareful: true }))) return;
    const sent = await out.save({ Path });
    setSaid(sent.ok ? null : { kind: "danger", text: faultText(sent.error) });
    void refetch();
    again("EmailAddresses");
  };
  return (
    <section aria-label="Sign-in">
      <h3>Sign-in</h3>
      <p>{stateText(now)}</p>
      {receiveText(now) && <p className={styles.fault}>{receiveText(now)}</p>}
      {said && <Bar kind={said.kind}>{said.text}</Bar>}
      {isOAuth && (
        <div className={styles.line}>
          <Button busy={start.isSaving} onPress={() => void begin()}>
            Sign in...
          </Button>
          {now.CredentialState !== "None" && (
            <Button busy={out.isSaving} onPress={() => void signOut()}>
              Sign Out
            </Button>
          )}
        </div>
      )}
      {pending?.UserCode && pending.VerificationUri && (
        <p role="status">
          {"Open "}
          <a href={pending.VerificationUri} target="_blank" rel="noreferrer">
            {pending.VerificationUri}
          </a>
          {" and enter the code "}
          <strong>{pending.UserCode}</strong>. This page waits for it.
        </p>
      )}
      {pending?.AuthorizeUrl && !pending.UserCode && (
        <>
          <ol>
            <li>
              <a href={pending.AuthorizeUrl} target="_blank" rel="noreferrer">
                Open the mail service
              </a>
              {` and sign in as ${row.EmailUsername}.`}
            </li>
            <li>At the end the browser says that it can't reach a page. That is right so.</li>
            <li>Copy the whole address of that page, and put it here within 10 minutes.</li>
          </ol>
          <NoteField kind={null} label="Address of that page" rows={3} value={pasted} onChange={setPasted} />
          <div className={styles.line}>
            <Button kind="primary" busy={complete.isSaving} onPress={() => void finish()}>
              Finish the sign-in
            </Button>
            <Button onPress={() => setPending(null)}>Cancel</Button>
          </div>
        </>
      )}
    </section>
  );
}

const textOf = (one: Schemas["EmailCertificate"]): string =>
  [one.Subject, `until ${shortDate(one.NotAfter.slice(0, 10))}`, one.Purpose].filter(Boolean).join(", ");
const skipped = {
  NoPrivateKey: "it has no private key",
  NotBound: "it isn't of this address",
  NotValidToday: "it isn't valid today",
  NotUsable: "it can neither sign nor encrypt",
  NotAuthority: "it isn't an authority's",
} as const;

/** For Direct, the encrypted email between practices. */
function Certificates({ EmailAddressNum }: { EmailAddressNum: number }) {
  const id = useId();
  const Path = { EmailAddressNum };
  const { data, error, refetch } = useApi("listEmailAddressCertificates", { Path });
  const importing = useSave("importEmailAddressCertificate");
  const anchoring = useSave("importEmailTrustAnchor");
  const ask = useAsk();
  const [password, setPassword] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [said, setSaid] = useState<{ kind: "danger" | "done"; text: string } | null>(null);
  const say = (wrong: unknown) => setSaid({ kind: "danger", text: faultText(wrong) });
  const describe = ({ Kept, Skipped }: Schemas["EmailCertificateImport"]) =>
    [
      ...Kept.map(textOf),
      ...Skipped.map(({ Thumbprint, Reason }) => `Not taken: ${Thumbprint.slice(0, 8)}, as ${skipped[Reason]}`),
    ].join("; ");
  const take = async () => {
    if (!file) return;
    setSaid(null);
    const Pkcs12 = await base64Of(file);
    const Body = { Pkcs12, Password: password };
    const dry = await importing.save({ Path, Body: { ...Body, DryRun: true } });
    if (!dry.ok) return say(dry.error);
    const text = [
      describe(dry.data),
      dry.data.Replaced.length > 0 ? `It takes the place of: ${dry.data.Replaced.map(textOf).join("; ")}` : "",
    ]
      .filter(Boolean)
      .join(". ");
    if (!(await ask({ title: "Import this certificate?", text, yes: "Import", isCareful: true }))) return;
    const ReplaceThumbprints = dry.data.Replaced.map(({ Thumbprint }) => Thumbprint);
    const sent = await importing.save({ Path, Body: { ...Body, ReplaceThumbprints } });
    if (!sent.ok) return say(sent.error);
    setPassword("");
    setFile(null);
    setSaid({ kind: "done", text: "The certificate is in the practice's key store." });
    void refetch();
  };
  const anchor = async (event: ChangeEvent<HTMLInputElement>) => {
    const [chosen] = event.target.files ?? [];
    event.target.value = "";
    if (!chosen) return;
    setSaid(null);
    const Certificate = await base64Of(chosen);
    const dry = await anchoring.save({ Body: { Certificate, DryRun: true } });
    if (!dry.ok) return say(dry.error);
    const text = `Direct messages from every address whose certificate it issued are then trusted. ${describe(dry.data)}`;
    if (!(await ask({ title: "Trust this authority?", text, yes: "Trust it", isCareful: true }))) return;
    const sent = await anchoring.save({ Body: { Certificate, DryRun: false } });
    if (!sent.ok) return say(sent.error);
    setSaid({ kind: "done", text: "The trust anchor was imported." });
  };
  return (
    <details>
      <summary>Certificate for Direct</summary>
      {error !== null && <p role="alert">{faultText(error)}</p>}
      {data?.data.Items.map((one) => (
        <p key={one.Thumbprint}>
          {textOf(one)} {one.IsValidToday === false && <Mark kind="danger">Not valid today</Mark>}
        </p>
      ))}
      {data?.data.Items.length === 0 && <p className={styles.quiet}>There is none.</p>}
      {said && <Bar kind={said.kind}>{said.text}</Bar>}
      <p>
        <label htmlFor={`${id}file`}>Certificate with private key (.pfx, .p12)</label>
        <input
          id={`${id}file`}
          type="file"
          accept=".pfx,.p12"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </p>
      {file && (
        <Fields>
          <TextField label="Password of the file" type="password" value={password} onChange={setPassword} />
          <Button busy={importing.isSaving} onPress={() => void take()}>
            Check and import
          </Button>
        </Fields>
      )}
      <p>
        <label htmlFor={`${id}anchor`}>Trust anchor (.cer, .crt, .der, .pem)</label>
        <input id={`${id}anchor`} type="file" accept=".cer,.crt,.der,.pem" onChange={(event) => void anchor(event)} />
      </p>
    </details>
  );
}
