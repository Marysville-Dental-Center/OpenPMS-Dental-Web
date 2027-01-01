// SPDX-License-Identifier: AGPL-3.0-or-later
// Email addresses (FormEmailAddressEdit.cs, EmailSignInFlow.cs): what they need, and the way of a sign-in at the mail service.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export type Address = ListRows["EmailAddresses"];
export type Kind = Schemas["OAuthType"];
export const kinds: readonly { value: Kind; text: string }[] = [
  { value: "None", text: "Password" },
  { value: "Google", text: "Gmail (OAuth)" },
  { value: "Microsoft", text: "Microsoft 365" },
];

export interface AddressDraft {
  EmailUsername: string;
  SenderAddress: string;
  AuthenticationType: Kind;
  UserNum: number | null;
  /** Only a new one. What is stored is never read. */
  password: string;
  SMTPserver: string;
  ServerPort: string;
  UseSSL: boolean;
  Pop3ServerIncoming: string;
  ServerPortIncoming: string;
  DownloadInbox: boolean;
  QueryString: string;
}

export const draftOf = (row: Address | undefined): AddressDraft => ({
  EmailUsername: row?.EmailUsername ?? "",
  SenderAddress: row?.SenderAddress ?? "",
  AuthenticationType: row?.AuthenticationType ?? "None",
  UserNum: row?.UserNum || null,
  password: "",
  SMTPserver: row?.SMTPserver ?? "",
  ServerPort: String(row?.ServerPort ?? 587),
  UseSSL: row?.UseSSL ?? true,
  Pop3ServerIncoming: row?.Pop3ServerIncoming ?? "",
  ServerPortIncoming: String(row?.ServerPortIncoming ?? 995),
  DownloadInbox: row?.DownloadInbox ?? false,
  QueryString: row?.QueryString ?? "",
});

const isPort = (text: string) => /^\d{1,5}$/.test(text.trim()) && Number(text) <= 65535;

export function addressFault(
  draft: AddressDraft,
  row: Address | undefined,
  all: readonly Address[],
  userName: (user: number) => string,
): string | null {
  const name = draft.EmailUsername.trim().toLowerCase();
  if (!name) return "Please enter a valid email address.";
  const others = all.filter((one) => one.EmailAddressNum !== row?.EmailAddressNum);
  if (others.some((one) => one.EmailUsername.trim().toLowerCase() === name))
    return "This email address already exists.";
  if (draft.UserNum && others.some((one) => one.UserNum === draft.UserNum))
    return `User email already exists for ${userName(draft.UserNum)}.`;
  if (draft.AuthenticationType !== "None") return null;
  if (!draft.SMTPserver.trim()) return "The outgoing server is required.";
  if (!isPort(draft.ServerPort)) return "Invalid outgoing port number.";
  return isPort(draft.ServerPortIncoming) ? null : "Invalid incoming port number.";
}

/** As it is stored: an address that signs in has the words in the place of servers that the program shows. */
export function stored(draft: AddressDraft) {
  const { AuthenticationType, DownloadInbox } = draft;
  const common = {
    EmailUsername: draft.EmailUsername.trim(),
    SenderAddress: draft.SenderAddress.trim(),
    AuthenticationType,
    UserNum: draft.UserNum,
    UseSSL: draft.UseSSL,
  };
  if (AuthenticationType === "None")
    return {
      ...common,
      SMTPserver: draft.SMTPserver.trim(),
      ServerPort: Number(draft.ServerPort),
      Pop3ServerIncoming: draft.Pop3ServerIncoming.trim(),
      ServerPortIncoming: Number(draft.ServerPortIncoming),
      DownloadInbox: false,
      QueryString: "",
    };
  const service = AuthenticationType === "Google" ? "gmail.com" : "outlook.com";
  return {
    ...common,
    SMTPserver: `smtp.${service}`,
    ServerPort: 0,
    Pop3ServerIncoming: DownloadInbox ? `pop.${service}` : "",
    ServerPortIncoming: 0,
    DownloadInbox,
    QueryString: AuthenticationType === "Google" && DownloadInbox ? draft.QueryString.trim() : "",
  };
}

const unread = /\s*\bis:unread\b/i;
export const isUnreadOnly = (search: string): boolean => unread.test(search);
export const withUnread = (search: string, isOn: boolean): string =>
  isOn === isUnreadOnly(search)
    ? search
    : isOn
      ? `${search.trim()} is:unread`.trim()
      : search.replace(unread, "").trim();

export function stateText({ AuthenticationType, CredentialState, SignedInAs, EmailUsername }: Schemas["EmailAddress"]) {
  const isPassword = AuthenticationType === "None";
  if (CredentialState === "Stored")
    return isPassword ? "A password is stored." : `Signed in as ${SignedInAs || EmailUsername}.`;
  if (CredentialState === "NeedsSignIn")
    return isPassword
      ? "The mail server refused the password."
      : "The mail service refused the sign-in. Sign in again.";
  return isPassword ? "No password is stored." : "Not signed in.";
}

const receiveFaults: Readonly<Record<string, string>> = {
  sign_in_needed: "a sign-in is needed",
  password_refused: "the password was refused",
  read_access_not_granted: "reading wasn't allowed at the sign-in",
  server_unreachable: "the mail server didn't answer",
  certificate_not_trusted: "the mail server's certificate isn't trusted",
  mail_service_error: "the mail service had an error",
};
export const receiveText = ({ LastReceiveError }: Schemas["EmailAddress"]): string =>
  LastReceiveError ? `The last download failed: ${receiveFaults[LastReceiveError] ?? LastReceiveError}.` : "";

const signInFaults: Readonly<Record<string, string>> = {
  access_denied: "The sign-in was canceled.",
  cancelled: "The sign-in was canceled.",
  wrong_mailbox: "Another mailbox was signed in. Sign in as the one of this address.",
  consent_required: "An administrator of the mail service has to allow the program first.",
  client_not_found: "The mail service doesn't know the practice's program. Look at it in Program Links.",
  redirect_not_registered: "The mail service doesn't know the way back. Look at it in Program Links.",
  blocked_by_policy: "A rule of the mail service doesn't allow this sign-in.",
};
export function signInText({ Status, Error: code, SignedInAs }: Schemas["EmailSignIn"]): string {
  if (Status === "SignedIn") return `Signed in as ${SignedInAs ?? "this mailbox"}.`;
  if (Status === "Expired") return "The sign-in took longer than 10 minutes and expired. Try again.";
  if (Status === "Pending") return "Waiting for the sign-in.";
  return signInFaults[code ?? ""] ?? `The sign-in did not complete${code ? ` (${code})` : ""}.`;
}

/** Where the mail service sends the browser at the end. Nothing listens there: what one needs stands in the address. */
export const redirectFor = (kind: Kind): string =>
  kind === "Microsoft" ? "http://localhost:53682/" : "http://127.0.0.1:53682/";

/** What is in the address at which the browser ended. */
export function returned(text: string): { State: string; Code?: string; Error?: string } | null {
  let query: URLSearchParams;
  try {
    const at = text.trim();
    query = new URL(at.includes("://") ? at : `http://${at}`).searchParams;
  } catch {
    return null;
  }
  const State = query.get("state");
  const Code = query.get("code");
  const wrong = query.get("error");
  return State && (Code || wrong) ? { State, ...(Code && { Code }), ...(wrong && { Error: wrong }) } : null;
}

/* Templates and autographs */

export type Template = ListRows["EmailTemplates"];
export interface TemplateFile {
  /** Nothing for one that was just added. */
  key: number | null;
  ActualFileName: string;
  DisplayedFileName: string;
}
export interface TemplateDraft {
  Description: string;
  Subject: string;
  BodyText: string;
  TemplateType: Schemas["EmailType"];
  files: readonly TemplateFile[];
}
export const templateFault = ({ Description, Subject, BodyText, files }: TemplateDraft): string | null =>
  !Subject && !BodyText
    ? "Both the subject and body of the template cannot be left blank."
    : !Description.trim()
      ? "Please enter a description."
      : files.some(({ DisplayedFileName }) => !DisplayedFileName.trim())
        ? "Each file needs a name."
        : null;

/** Put where one was writing. */
export const putIn = (text: string, field: string, at: number): string =>
  `${text.slice(0, at)}[${field}]${text.slice(at)}`;
