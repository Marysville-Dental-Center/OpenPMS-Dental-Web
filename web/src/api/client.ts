// SPDX-License-Identifier: AGPL-3.0-or-later
// Requests to the web server and, through it, to the API (docs/web-server.md).

import { loadTables, tables, tablesNow } from "./tables";
import type { Operations, Schemas } from "./types";

/** What the page is given at the start. */
export interface Session {
  /** The number of this sign-in. No secret. */
  SessionId: string;
  /** A secret that each request but a read carries. It stays in memory. */
  CsrfToken: string;
  User: { UserNum: number; UserName: string };
  /** When the session ends at the latest. */
  EndsAt: string;
  /** It ends after so many minutes without use; null: it doesn't. */
  IdleMinutes: number | null;
  Workstation: { Name: string; IsShared: boolean; HasHelper: boolean };
  /** The web server's version. */
  Version: string;
  /** It can hold this session for a patient (`handOver`). Not there: this web server can't do it yet. */
  CanHandOver?: boolean;
  /** Everything can be looked at, and the web server passes no save on. Not there: this web server doesn't have that. */
  ReadingOnly?: boolean;
  /** A patient has it: it answers what was named and nothing else, and leads nowhere but to a sign-in. */
  InHand?: boolean;
  /** When the web server takes it from the patient. Not there: this web server doesn't tell it yet. */
  HandEndsAt?: string;
  /** The patient can have more time, once more at least (`moreTime`). */
  CanExtendHand?: boolean;
}

/** The ways to sign in. */
export interface SignInWays {
  Ways: ("Windows" | "Form" | "Trial")[];
  /** The practice has the name typed, so there are no `Users`. */
  IsNameTyped: boolean;
  /** A second person can sign in for one act. Not there: this web server can't do it yet. */
  HasSigners?: boolean;
  Users: { UserNum: number; UserName: string }[];
}

/** An answer that is no success. Pages branch on `code` only. */
export class ApiError extends Error {
  override readonly name = "ApiError";
  /** The server's number of the request, for support. */
  readonly request: string | null;
  /** After so many seconds it is worth another try; null: the server doesn't say. */
  readonly after: number | null;

  constructor(
    readonly problem: Schemas["Problem"] & {
      EndedReason?: string | null;
      /** With `locked_out`: when one can try again. */
      Until?: string | null;
      /** With `several_users`: whom to choose from. */
      Users?: { UserNum: number; UserName: string }[];
    },
    request: string | null,
    after: number | null = null,
  ) {
    super(problem.detail ?? problem.title);
    this.request = request;
    this.after = after;
  }

  get status(): number {
    return this.problem.status;
  }

  get code(): string {
    return this.problem.code;
  }
}

type Inputs<Name extends keyof Operations> = Omit<Operations[Name], "Answer">;
type Needed<T> = { [K in keyof T]-?: undefined extends T[K] ? never : K }[keyof T];

export interface Options {
  /** The same for the same save, however often it is sent. Made when the form opens. */
  idempotencyKey?: string;
  /** The `ETag` that the record had when it was read. */
  ifMatch?: string;
  /** The `ETag` of an answer that the page still has: `notModified` is then possible. */
  ifNoneMatch?: string;
  /** A read that is answered beside the save, as the API describes `Openpms-Screen`. */
  screen?: string;
  /** The page asks by itself. Such a request doesn't keep the session alive. */
  background?: boolean | "reread";
  /** Who signs, when it is somebody else than who is signed in, and who signs in the second box. The number of `signInSigner`. */
  signers?: readonly [first?: string | undefined, second?: string | undefined] | undefined;
  signal?: AbortSignal;
}

/** An answer with what the page needs of its headers. */
export interface Answer<T> {
  data: T;
  etag: string | null;
  /**
   * `<series>.<number>`. Of a read: every change up to this event is in the answer already. Of a save: a read with a lower number may not have it yet.
   * Null when the API doesn't say.
   */
  asOf: string | null;
  /** 304: `data` is undefined, and what the page has is still right. */
  notModified: boolean;
}

let session: Session | null = null;
const watchers = new Set<(now: Session | null) => void>();

/** Who is signed in, as far as the page knows. */
export const currentSession = (): Session | null => session;

/** Tells each change of the session. Gives back what ends it. */
export function onSession(tell: (now: Session | null) => void): () => void {
  watchers.add(tell);
  return () => watchers.delete(tell);
}

export function setSession(now: Session | null): void {
  session = now;
  for (const tell of watchers) tell(now);
}

/** The codes after which nobody is signed in here any more. */
const ENDED = new Set(["not_signed_in", "session_ended", "another_user"]);

/** What the patient who has it may ask, as "GET /api/v1/...". Only the tab that handed it over has any. */
let handed: ReadonlySet<string> = new Set();

/** The staff's way back, and the end. These go out always. */
const isWayBack = (address: string) => /^\/app\/(session|signin|signout)\b/.test(address);

/** A page reads by itself while a patient has it. Such a read waits until the staff is back; a save never does. */
const rests = (method: string, address: string, { idempotencyKey }: Options): boolean =>
  (method === "GET" || (address.startsWith("/api/") && !idempotencyKey)) &&
  !isWayBack(address) &&
  !handed.has(`${method} ${address}`);

/** Until the same person is signed in again. When it is somebody else, nobody waits for the answer any more: their page is gone. */
const isBack = (asked: Session | null, signal: AbortSignal | undefined): Promise<void> =>
  new Promise((go, stop) => {
    const end = onSession((now) => look(now));
    const look = (now: Session | null) => {
      if (!now || now.InHand) return;
      end();
      if (now.User.UserNum === asked?.User.UserNum) go();
    };
    // The refusal may come when the staff is back already.
    look(session);
    signal?.addEventListener(
      "abort",
      () => {
        end();
        stop(signal.reason);
      },
      { once: true },
    );
  });

/** So often a picture is asked for again while the server has no place for it. */
const PATIENT = 5;

/**
 * What rests while a patient has it waits here (`rests`), also after the refusal `in_hand`, when the web server knew it first. Else two
 * refusals of the web server say that nothing was done and that the same request will do: `send_again`, when a file came with a token that was too old, and
 * `busy`, when too many pictures are under way. Nothing else is ever sent twice here. The API's own `busy` goes to the page: that may be about a save.
 *
 * For the files beside this one; a page has `ask` and what they give.
 */
export async function send(
  method: string,
  address: string,
  body: unknown,
  options: Options,
  csrf: string | undefined,
): Promise<Response> {
  let began = session;
  let secret = csrf;
  const rest = async () => {
    options.signal?.throwIfAborted();
    await isBack(began, options.signal);
    began = session;
    secret = session?.CsrfToken;
  };
  if (session?.InHand && rests(method, address, options)) await rest();
  for (let tries = 1; ; tries++) {
    try {
      return await once(method, address, body, options, secret);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code === "in_hand" && rests(method, address, options)) {
        await rest();
        continue;
      }
      const isFile = error.code === "send_again" && body instanceof FormData && tries === 1;
      const isPicture = error.code === "busy" && address.startsWith("/app/images/") && tries <= PATIENT;
      if (!isFile && !isPicture) throw error;
      await new Promise((go) => setTimeout(go, (error.after ?? 1) * 1000));
      options.signal?.throwIfAborted();
      // Never in the name of somebody else, who may have signed in meanwhile.
      if (session !== began) throw error;
    }
  }
}

async function once(
  method: string,
  address: string,
  body: unknown,
  options: Options & { keepalive?: true },
  csrf: string | undefined,
) {
  const headers = new Headers({ Accept: "application/json" });
  const asked = session;
  if (asked) headers.set("Openpms-Session", asked.SessionId);
  // A read carries no secret; only the sign-in by ticket is a read that needs the header.
  if (csrf && (method !== "GET" || csrf === "signin")) headers.set("Openpms-Csrf", csrf);
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);
  if (options.ifMatch) headers.set("If-Match", options.ifMatch);
  if (options.ifNoneMatch) headers.set("If-None-Match", options.ifNoneMatch);
  // A patient gets nothing of the staff's page with the answer.
  if (options.screen && !asked?.InHand) headers.set("Openpms-Screen", options.screen);
  if (options.background) headers.set("Openpms-Background", String(options.background));
  const [signer, second] = options.signers ?? [];
  if (signer) headers.set("Openpms-Sign-As", signer);
  if (second) headers.set("Openpms-Sign-As-2", second);
  const request: RequestInit = { method, headers, credentials: "same-origin", cache: "no-store" };
  if (options.signal) request.signal = options.signal;
  if (options.keepalive) request.keepalive = true;
  // The browser itself writes the kind of a form with a file, as only it knows where its parts end.
  if (body instanceof Blob || body instanceof FormData) request.body = body;
  else if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    request.body = JSON.stringify(body);
  }
  const answer = await fetch(address, request);
  if (answer.ok || answer.status === 304) return answer;
  const number = answer.headers.get("Openpms-Request");
  const problem = await answer.json().catch(() => null);
  const error = new ApiError(
    typeof problem?.code === "string"
      ? // What came says it, whatever stands in it or is missing there.
        { ...problem, status: answer.status, title: problem.title ?? "The server refused it and didn't say why." }
      : {
          type: "about:blank",
          title: "The server gave an answer that the page can't read.",
          status: answer.status,
          code: "no_problem",
        },
    number,
    Number(answer.headers.get("Retry-After")) || null,
  );
  // Only if nobody has signed in since this request went out.
  if (ENDED.has(error.code) && session === asked) setSession(null);
  // It was handed over in another tab, or the answer that says so here is still on its way.
  if (error.code === "in_hand" && asked && session === asked && !asked.InHand) setSession({ ...asked, InHand: true });
  throw error;
}

/** A request of the web server's own, `/app/...`. */
async function own<T>(method: string, address: string, body?: unknown, csrf?: string): Promise<T> {
  const answer = await send(method, `/app/${address}`, body, {}, csrf);
  return (answer.status === 204 ? undefined : await answer.json()) as T;
}

/**
 * For what the specification doesn't have yet and a later server lists among its features: an address of the API with its version. Whoever needs it
 * keeps such addresses and shapes in one file, until `ask` knows them.
 */
export async function sendOwn<T>(
  method: string,
  address: string,
  body: unknown,
  /** `keepalive`: the page goes away while it is sent, and the browser sends it all the same. */
  options: Options & { keepalive?: true } = {},
): Promise<T> {
  const answer = await send(method, address, body, options, session?.CsrfToken);
  return (answer.status === 204 ? undefined : await answer.json()) as T;
}

/** Who is signed in; null when nobody is. */
export async function readSession(): Promise<Session | null> {
  try {
    setSession(await own<Session>("GET", "session"));
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    setSession(null);
  }
  return session;
}

export const signInWays = (): Promise<SignInWays> => own("GET", "signin");

/**
 * With the Windows account of this computer; an `ApiError` with status 401 when the browser shows none. `userNum` is the one chosen after `several_users`.
 * By itself the page asks only in a browser where it has worked before (docs/web-server.md, "Session").
 */
export async function signInWithWindows(userNum?: number): Promise<Session> {
  const query = userNum === undefined ? "" : `?UserNum=${userNum}`;
  const now = await own<Session>("GET", `signin/windows${query}`, undefined, "signin");
  setSession(now);
  return now;
}

/** With name and password, `UserNum` after `several_users`; or as a user of the trial. */
export async function signIn(
  how: { UserName: string; Password: string; UserNum?: number } | { UserNum: number },
): Promise<Session> {
  const now = await own<Session>("POST", "Password" in how ? "signin" : "signin/trial", how, "signin");
  setSession(now);
  return now;
}

/** Somebody who signs beside the one who is signed in. Good for one save, on this page only. */
export interface Signer {
  /** A number for this act, no secret. */
  SignerId: string;
  User: { UserNum: number; UserName: string };
}

/** The ways are those of `signIn`, but not the account of this computer: that is the other one's. Who is signed in stays so. */
export const signInSigner = (
  how: { UserName: string; Password: string; UserNum?: number } | { UserNum: number },
): Promise<Signer> => own("POST", "Password" in how ? "signers" : "signers/trial", how, session?.CsrfToken);

/** They don't sign after all. */
export const endSigner = ({ SignerId }: Signer): Promise<void> =>
  own("DELETE", `signers/${encodeURIComponent(SignerId)}`, undefined, session?.CsrfToken);

/** An operation with the numbers and the query of its address. */
export type Named = {
  [N in keyof Operations]: { Operation: N } & Omit<Operations[N], "Answer" | "Body">;
}[keyof Operations];

/** So many saves the web server takes. */
export const mostHanded = 5;
/**
 * A save for a patient. `Body`: what it must have, word for word. A save whose address doesn't say which record it is names it here, such as
 * `{ SheetNum: 71 }`; the web server takes it for no other one.
 */
export type HandedSave = {
  [N in keyof Operations]: { Operation: N } & Omit<Operations[N], "Answer" | "Body"> &
    (Operations[N] extends { Body: infer B } ? { Body?: Partial<B> } : object);
}[keyof Operations];
export type HandedSaves = readonly [HandedSave, ...HandedSave[]];

/**
 * A patient gets it, for one of these saves and for these reads (docs/web-server.md): the first save that is done closes the others, and one in
 * doubt leaves only itself open. Once this is done the web server answers nothing else any more, and the session never is an ordinary one again:
 * somebody of the staff signs in. When it throws, nothing was handed over.
 */
export async function handOver(saves: HandedSaves, reads: readonly Named[] = []): Promise<void> {
  await loadTables();
  const before = session;
  const of = ({ Operation, ...inputs }: HandedSave | Named) => {
    const address = (addressOf as (name: keyof Operations, inputs: object) => string)(Operation, inputs);
    return { Method: tablesNow().PATHS[Operation][0], Address: address };
  };
  const api = ({ Method, Address }: ReturnType<typeof of>) => ({ Method, Address: Address.slice("/api/v1".length) });
  const [Saves, Reads] = [saves.map(of), reads.map(of)];
  const bodyOf = (save: HandedSave) => ("Body" in save && save.Body ? { Body: save.Body } : {});
  await sayLastWords();
  const now = await own<Session>(
    "POST",
    "hand",
    {
      Saves: saves.map((save) => ({ ...api(of(save)), ...bodyOf(save) })),
      // Beside an eForm the web server takes none, and nothing stands for none.
      ...(Reads.length > 0 && { Reads: Reads.map((one) => api(one).Address) }),
    },
    before?.CsrfToken,
  );
  handed = new Set([...Saves, ...Reads].map(({ Method, Address }) => `${Method} ${Address}`));
  // The stream may have said it already. Somebody who signed in meanwhile stays.
  if (session?.SessionId === before?.SessionId) setSession(now);
}

/** The patient who has it needs more time. What they may do stays the same. Refused with `no_more_time` when none is left. */
export async function moreTime(): Promise<void> {
  const before = session;
  const now = await own<Session>("POST", "hand/more", undefined, before?.CsrfToken);
  if (session?.SessionId === before?.SessionId) setSession(now);
}

/** What has to reach the server while this person is still signed in. Each gives back what is waited for, or nothing. */
const lastWords = new Set<() => Promise<unknown> | null>();
/** So long the end waits for it. */
const lastMoments = 3_000;
/** `task` is called before the sign-out, and before a patient gets the page. Gives back what takes it away. */
export function beforeSignOut(task: () => Promise<unknown> | null): () => void {
  lastWords.add(task);
  return () => void lastWords.delete(task);
}
async function sayLastWords(): Promise<void> {
  const all = [...lastWords].flatMap((task) => task() ?? []);
  if (all.length === 0) return;
  await Promise.race([Promise.allSettled(all), new Promise((go) => setTimeout(go, lastMoments))]);
}

export async function signOut(): Promise<void> {
  const before = session;
  if (before) {
    await sayLastWords();
    await own("POST", "signout", undefined, before.CsrfToken);
  }
  setSession(null);
}

/** An appointment in the copy of the schedule (docs/web-server.md, "Copy of the schedule"). */
export interface CopiedRow {
  /** "08:55" */
  Time: string;
  Minutes: number;
  Operatory: string;
  OperatoryOrder: number;
  Provider: string;
  Status: string;
  Confirmation: string;
  PatNum: number;
  LName: string;
  FName: string;
  MiddleI: string;
  Preferred: string;
  /** null: none is entered, or this person may not see it. */
  Birthdate: string | null;
  WirelessPhone: string;
  HmPhone: string;
  WkPhone: string;
  Procedures: string;
  Note: string;
  MedUrgNote: string;
  Premed: boolean;
  HasMedicalAlert: boolean;
  /** null: nobody has said, which isn't the same as none. */
  Medical: {
    IsShown: boolean;
    AllergiesState: string;
    Allergies: { Description: string; Reaction: string; IsUnknown: boolean }[];
    ProblemsState: string;
    Problems: { DiseaseName: string; IsUnknown: boolean }[];
  } | null;
}

export interface CopiedDay {
  ReadAt: string;
  Date: string;
  Rows: CopiedRow[];
  /** Names of operatories that this person may not see. */
  NotShown: string[];
}

/** The days of one's own copy of the schedule; `no_copy` when there is none. It is there also while the API is away. */
export const readCopy = (): Promise<{ ReadAt: string; Days: string[] }> => own("GET", "schedule-copy");

/** Each look is told to the audit trail, when it can be reached again. */
export const readCopiedDay = (day: string): Promise<CopiedDay> => own("GET", `schedule-copy/${day}`);

/** Whether the API answers again. The web server looks by itself: nothing is asked in somebody's name, and nothing of a patient. */
export const isCopyOver = (): Promise<{ IsBack: boolean }> => own("GET", "schedule-copy/Back");

/** Before the print window opens. */
export const copyPrinted = (day: string): Promise<void> =>
  own("POST", `schedule-copy/${day}/printed`, undefined, session?.CsrfToken);

/** An HL7 definition that the program has built in, as a new one begins, and all fields that a definition can name (docs/web-server.md, "HL7"). */
export interface BuiltInHl7 {
  Definitions: readonly Omit<Schemas["HL7DefWhole"], "HL7DefNum">[];
  Fields: readonly { Name: string; DataType: Schemas["DataTypeHL7"]; TableId: string }[];
}
export const readBuiltInHl7 = (): Promise<BuiltInHl7> => own("GET", "hl7/definitions");

/** Somebody typed, clicked or touched. The caller sends it at most once a minute. */
export const stillActive = (): Promise<void> => own("POST", "active", undefined, session?.CsrfToken);

/** Why somebody may see an image that isn't the chart's own, as `getDocumentFile` describes it. */
export type ImageReason = Omit<NonNullable<Operations["getDocumentFile"]["Query"]>, "Attachment">;

/** The most claims in one PDF. */
export const mostClaims = 100;
/** The papers that the web server draws from what the API has filled (docs/web-server.md, "Papers"). */
/**
 * `Pictures: false` only once a person has chosen it, where the server can't draw one of them. `Cut: true` only once a person has agreed that the texts which the
 * server has named (`paper_cut`) end at the foot of their fields.
 */
export type Paper =
  /** One after the other in one PDF. */
  | { Claims: readonly number[]; Pictures?: boolean }
  | { Statement: number; Fresh?: boolean; IncludePatientLastName?: boolean; ExcludeTransfers?: boolean }
  | { Deposit: number; Pictures?: boolean; Cut?: boolean }
  /** A check of an accounting transaction, drawn on this account. Without `SheetDefNum` on the practice's only layout for checks, or the program's. */
  | { Check: number; AccountNum: number; SheetDefNum?: number; ClinicNum?: number; Pictures?: boolean; Cut?: boolean }
  | { PerioExam: number; Previous?: boolean; PreviousProbing?: boolean }
  /** An electronic form that is stored, with the questions that show with its answers. */
  | { EForm: number }
  /** The account of this patient by date of service, or of the whole family. `Details`: what is still open stands at each procedure too. */
  | { ServiceDates: number; Family: boolean; Details: boolean }
  /** A sheet that is stored, as it was filled and signed. */
  | { StoredSheet: number; Pictures?: boolean; Cut?: boolean }
  /** A layout of the practice's, with the name of each field in its place. */
  /** `Language`: the fields of one language; without it those of the usual one. */
  | { SheetDef: number; Language?: string }
  /** A claim form of the practice's, with the name of each item in its place; `Blank`: with no text at all, to be filled in by hand. */
  | { ClaimForm: number; Blank?: boolean; Pictures?: boolean }
  /** A new sheet that nobody has typed into: what `fillSheet` takes. It can have a text of somebody's, so it goes in the body. */
  | { Sheet: object; Cut?: boolean }
  /** The progress notes, or the day report for the hospital: the rows as the page shows them. The server reads them again and compares. */
  | { Chart: object };

/** A paper as a PDF. Nothing is stored by it. */
export async function readPaper(paper: Paper, options: Options = {}): Promise<Blob> {
  if ("Sheet" in paper)
    return fileOf(
      await send("POST", `/app/papers/Sheets${paper.Cut ? "?Cut=true" : ""}`, paper.Sheet, options, session?.CsrfToken),
    );
  if ("Chart" in paper)
    return (await send("POST", "/app/papers/Chart", paper.Chart, options, session?.CsrfToken)).blob();
  const query = new URLSearchParams();
  const at = (kind: string, number: number, choices: object): string => {
    for (const [name, is] of Object.entries(choices)) if (is !== undefined) query.set(name, String(is));
    return `${kind}/${number}`;
  };
  let address: string;
  if ("Claims" in paper) {
    address = "Claims";
    for (const ClaimNum of paper.Claims) query.append("ClaimNum", String(ClaimNum));
    if (paper.Pictures === false) query.set("Pictures", "false");
  } else if ("Statement" in paper) {
    const { Statement, ...choices } = paper;
    address = at("Statements", Statement, choices);
  } else if ("Check" in paper) {
    const { Check, ...choices } = paper;
    address = at("Checks", Check, choices);
  } else if ("Deposit" in paper) address = at("Deposits", paper.Deposit, { Pictures: paper.Pictures, Cut: paper.Cut });
  else if ("ServiceDates" in paper) {
    const { ServiceDates, ...choices } = paper;
    address = at("ServiceDates", ServiceDates, choices);
  } else if ("StoredSheet" in paper)
    address = at("Sheets", paper.StoredSheet, { Pictures: paper.Pictures, Cut: paper.Cut });
  else if ("EForm" in paper) address = at("EForms", paper.EForm, {});
  else if ("SheetDef" in paper) address = at("SheetDefs", paper.SheetDef, { Language: paper.Language });
  else if ("ClaimForm" in paper)
    address = at("ClaimForms", paper.ClaimForm, { Blank: paper.Blank, Pictures: paper.Pictures });
  else {
    const { PerioExam, ...choices } = paper;
    address = at("PerioExams", PerioExam, choices);
  }
  return fileOf(
    await send("GET", `/app/papers/${address}${query.size ? `?${query}` : ""}`, undefined, options, undefined),
  );
}

/** With what the web server says of it. */
async function fileOf(answer: Response): Promise<Blob> {
  const file = await answer.blob();
  const cut = answer.headers.get("Openpms-Cut");
  if (cut) cuts.set(file, JSON.parse(cut) as readonly CutText[]);
  const missing = Number(answer.headers.get("Openpms-Missing-Pictures"));
  if (missing > 0) lacks.set(file, missing);
  const others = answer.headers.get("Openpms-Other-Fonts");
  if (others) otherFonts.set(file, JSON.parse(others) as readonly string[]);
  return file;
}
const otherFonts = new WeakMap<Blob, readonly string[]>();
/** The fonts that a paper's layout asks for and nobody has: it is drawn with the nearest ones. */
export const otherFontsOn = (file: Blob): readonly string[] => otherFonts.get(file) ?? [];
const lacks = new WeakMap<Blob, number>();
/** How many pictures of a paper that `readPaper` has read aren't in the practice's files any more. */
export const missingOn = (file: Blob): number => lacks.get(file) ?? 0;

/** The boxes of a claim's form that are too small for their text: its end isn't printed. */
export interface CutText {
  ClaimNum: number;
  Fields: readonly string[];
}
const cuts = new WeakMap<Blob, readonly CutText[]>();
/** What is cut on a paper that `readPaper` has read. */
export const cutOn = (file: Blob): readonly CutText[] => cuts.get(file) ?? [];

/** Every point of an image, in the form that the image viewer reads (docs/web-server.md, "Pictures"). `not_gray`: show the file itself. */
export async function readPicture(
  DocNum: number,
  /** `Colors`: a picture in color comes too, its longer side at most so many points, and its `type` says so (docs/web-server.md, "Pictures"). */
  reason: ImageReason & { Colors?: number } = {},
  options: Options = {},
) {
  const given = Object.entries(reason).filter(([, value]) => value !== undefined);
  const query = new URLSearchParams(given.map(([name, value]) => [name, String(value)]));
  const address = `/app/images/${DocNum}/Full${given.length ? `?${query}` : ""}`;
  const answer = await send("GET", address, undefined, options, undefined);
  const notModified = answer.status === 304;
  return {
    data: notModified ? undefined : await answer.arrayBuffer(),
    type: answer.headers.get("Content-Type") ?? "",
    /** Of one in color: as large as it was taken, which may be more than came. */
    width: Number(answer.headers.get("Openpms-Image-Width")),
    height: Number(answer.headers.get("Openpms-Image-Height")),
    etag: answer.headers.get("ETag"),
    notModified,
  };
}

/** The address of an operation with its numbers and filters. */
export function addressOf<Name extends keyof Operations>(name: Name, inputs?: Inputs<Name>): string {
  const { Path = {}, Query = {} } = (inputs ?? {}) as {
    Path?: Record<string, unknown>;
    Query?: Record<string, unknown>;
  };
  const path = tablesNow().PATHS[name][1].replace(/\{(\w+)\}/g, (_, field: string) => {
    if (Path[field] === undefined) throw new TypeError(`${name} needs ${field}`);
    return encodeURIComponent(String(Path[field]));
  });
  const query = Object.entries(Query)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(
      ([field, value]) =>
        `${field}=${Array.isArray(value) ? value.map((v) => encodeURIComponent(String(v))).join(",") : encodeURIComponent(String(value))}`,
    );
  return `/api/v1${path}${query.length ? `?${query.join("&")}` : ""}`;
}

type Rest<Name extends keyof Operations> = [Needed<Inputs<Name>>] extends [never]
  ? [inputs?: Inputs<Name>, options?: Options]
  : [inputs: Inputs<Name>, options?: Options];

/** An operation of the API, with its `ETag`. */
export async function ask<Name extends keyof Operations>(
  name: Name,
  ...[inputs, options = {}]: Rest<Name>
): Promise<Answer<Operations[Name]["Answer"]>> {
  const body = (inputs as { Body?: unknown } | undefined)?.Body;
  const { PATHS } = tables() ?? (await loadTables());
  const answer = await send(PATHS[name][0], addressOf(name, inputs), body, options, session?.CsrfToken);
  const notModified = answer.status === 304;
  const json = answer.headers.get("Content-Type")?.includes("json");
  const data = notModified || answer.status === 204 ? undefined : json ? await answer.json() : await answer.blob();
  return {
    data: data as Operations[Name]["Answer"],
    etag: answer.headers.get("ETag"),
    asOf: answer.headers.get("Openpms-As-Of"),
    notModified,
  };
}

/** An operation of the API: only what it answers. */
export async function api<Name extends keyof Operations>(
  name: Name,
  ...rest: Rest<Name>
): Promise<Operations[Name]["Answer"]> {
  return (await ask(name, ...rest)).data;
}

/** What a page holds for its user alone, and gives back. Nothing that somebody typed is ever among these. */
type Held = {
  setOrthoChartLock: { Path: { PatNum: number }; Body: { Holder: "Free" } };
  giveBackClaimEditLock: { Path: { ClaimNum: number }; Body: { ComputerName: string } };
};

/**
 * For a window that closes: gives back what it holds. The browser sends it although the page is gone, and nobody hears whether it arrived, so it is
 * never for a save. Whoever holds something must be able to lose it without this: a computer that is switched off says nothing.
 */
export function giveBack<Name extends keyof Held>(name: Name, inputs: Held[Name]): void {
  // Nobody is signed in any more, or a patient has the page: then the server would refuse it.
  if (!session || session.InHand || !tables()) return;
  const options = { idempotencyKey: crypto.randomUUID(), keepalive: true } as const;
  once(tablesNow().PATHS[name][0], addressOf(name, inputs as never), inputs.Body, options, session.CsrfToken).catch(
    () => {},
  );
}
