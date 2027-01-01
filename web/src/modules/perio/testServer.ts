// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: a server that knows the perio exams of Ines Demo, 912, and keeps what is saved.
import type { Exam } from "./exams";
import { exam, reading } from "./invented";

export interface Asked {
  method: string;
  address: string;
  headers: Headers;
  body: unknown;
}
export const asked: Asked[] = [];

/** What the server knows. A test changes it. */
export const known = {
  exams: [] as Exam[],
  granted: [] as { PermType: string; DateLimit?: string }[],
  prefs: {} as Record<string, string>,
  /** `false`: numbers go out when one leaves the exam. */
  savesWhileTyping: true,
  /** Hears of each change, as the stream tells it: before the answer of the save that made it. */
  tell: null as ((event: { EventNum: number; Type: string; PatNum: number; ServerDateTime: string }) => void) | null,
  eventNum: 0,
  /** An answer that comes instead, once, by the beginning of its address. */
  instead: [] as [method: string, begins: string, answer: () => Response | Promise<Response>][],
};
export function begin(): void {
  asked.length = 0;
  known.instead = [];
  known.tell = null;
  known.eventNum = 0;
  known.exams = [exam(1, "2026-06-15"), exam(2, "2026-12-31", [reading("Probing", 3, 3, 2, 3)])];
  known.granted = [{ PermType: "PerioEdit" }, { PermType: "PerioEditCopy" }, { PermType: "Setup" }];
  known.prefs = { PerioRedProb: "4" };
  known.savesWhileTyping = true;
}

const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
export const problem = (status: number, code: string) => json({ type: "", title: code, status, code }, status);

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "R. Muster" },
  EndsAt: "2027-01-01T06:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "ROOM-2", IsShared: false, HasHelper: false },
  Version: "0",
};
const ines = { PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient", Guarantor: 912 };

const chart = () => ({
  PatNum: 912,
  Exams: known.exams,
  MissingTeeth: [],
  ImplantTeeth: [19],
  CrownTeeth: [],
  Covers: { PatNums: [912] },
});
const lists = (): Record<string, unknown[]> => ({
  Prefs: Object.entries(known.prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  Defs: [
    { DefNum: 130, Category: "ImageCats", ItemOrder: 0, ItemName: "Made-up", ItemValue: "", IsHidden: false },
    { DefNum: 131, Category: "ImageCats", ItemOrder: 1, ItemName: "Tooth charts", ItemValue: "XT", IsHidden: false },
  ],
  Providers: [{ ProvNum: 7, Abbr: "MUST", IsHidden: false }],
  ForkSettings: known.savesWhileTyping ? [] : [{ SettingKey: "PerioAutoSaveSeconds", SettingValue: "0" }],
  UserOdPrefs: [],
});

/** The saves of an exam: refused when it was changed since it was read, as by the real server. */
function save({ method, address, headers, body }: Asked): Response {
  const num = Number(/perioexams\/(\d+)/.exec(address)?.[1] ?? 99);
  const own = known.exams.find((one) => one.PerioExamNum === num);
  if (num !== 99 && headers.get("If-Match") !== own?.ETag) return problem(412, "precondition_failed");
  if (method === "DELETE") {
    known.exams = known.exams.filter((one) => one !== own);
    return new Response(null, { status: 204 });
  }
  const given = body as { Measures?: Exam["Measures"]; ToothNums?: number[] };
  const change: Partial<Exam> = given.ToothNums ? { SkippedTeeth: given.ToothNums } : given;
  const next = { ...exam(num, "2026-12-31"), ...own, ...change, ETag: `"${num}.${asked.length}"` };
  known.exams = own ? known.exams.map((one) => (one === own ? next : one)) : [...known.exams, next];
  for (const Type of ["perioexam.updated", "periomeasure.updated"]) {
    known.eventNum += 1;
    known.tell?.({ EventNum: known.eventNum, Type, PatNum: 912, ServerDateTime: "" });
  }
  const AsOf = `s.${known.eventNum}`;
  const Screen = { AsOf, Operation: "getPerioChart", Result: "There", ETag: '"chart"', Body: chart() };
  return json({ ...next, Screen }, 200, { ETag: next.ETag });
}

function answer(one: Asked): Response | Promise<Response> {
  const { method, address } = one;
  const at = known.instead.findIndex(([of, begins]) => of === method && address.startsWith(`/api/v1${begins}`));
  const [found] = at < 0 ? [] : known.instead.splice(at, 1);
  if (found) return found[2]();
  if (address === "/app/session") return json(session);
  if (address === "/api/v1/auth/me") return json({ Permissions: known.granted });
  if (address === "/api/v1/capabilities") return json({ TimeZone: "America/Los_Angeles" });
  if (address === "/api/v1/patients/Search") return json({ Items: [ines], HasMore: false, ServerDateTime: "" });
  if (address.startsWith("/api/v1/referencedata")) {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    const Items = names.map((Name) => ({ Name, Version: "1", Rows: lists()[Name] ?? [] }));
    return json({ Items, ServerDateTime: "2026-12-31T18:00:00Z" });
  }
  if (address.startsWith("/api/v1/chartmodules/912")) return json({ PatNum: 912, Covers: { PatNums: [912] } });
  if (address.endsWith("/PerioChart"))
    return json(chart(), 200, { ETag: '"chart"', "Openpms-As-Of": `s.${known.eventNum}` });
  if (address.startsWith("/app/papers/PerioExams/"))
    return new Response("%PDF-1.4 made up", { headers: { "Content-Type": "application/pdf" } });
  if (address.startsWith("/api/v1/perioexams")) return save(one);
  if (address.startsWith("/api/v1/patients/912?ForPrint=true"))
    return json({ PatNum: 912, FName: "Ines", LName: "Demo", Birthdate: "1979-03-14", ClinicNum: null });
  if (address === "/api/v1/documents/Files")
    return json({ PatNum: 912, FileName: "perio.png", Sha256: "0".repeat(64) });
  return method === "GET" ? problem(404, "not_found") : new Response(null, { status: 204 });
}

export async function serve(address: string, { method = "GET", headers, body }: RequestInit): Promise<Response> {
  const one = {
    method,
    address,
    headers: headers as Headers,
    body: typeof body === "string" ? JSON.parse(body) : body,
  };
  asked.push(one);
  return await answer(one);
}
/** What was saved, without the questions of the frame. */
export const saves = (): Asked[] =>
  asked.filter(({ method, address }) => method !== "GET" && !/Search|\/app\//.test(address));
