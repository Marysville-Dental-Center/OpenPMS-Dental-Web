// SPDX-License-Identifier: AGPL-3.0-or-later
// Signed messages and Direct ones, which are encrypted. The certificates and the rules are the API's: here stands what one is shown and asked.
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { isPrefOn, type Lists, prefOf } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { simple } from "./address";

type Address = Pick<Schemas["EmailAddress"], "EmailAddressNum" | "EmailUsername">;

/** As whom the messages of an address are signed: itself, or its domain. Null: it has no certificate for that, and they go unsigned. */
export function signerOf({ EmailUsername }: Address, held: readonly Schemas["EmailCertificate"][]): string | null {
  const one = held.find(
    ({ Purpose, IsValidToday }) => (Purpose === "Signing" || Purpose === "Both") && IsValidToday !== false,
  );
  if (!one) return null;
  const address = simple(EmailUsername);
  return one.Binding === "Domain" ? address.slice(address.indexOf("@") + 1) : address;
}

/**
 * As whom a message from this address is signed, for one who may be told. `find` waits for the answer, for who sends before it is there. What
 * can't be read goes unsigned, as in the Windows app.
 */
export function useSigner(from: Address | undefined, isOn = true) {
  const rights = useRights();
  const isAsked = isOn && !!from && rights.isKnown && (rights.may("EmailSend") || rights.may("Setup"));
  const { data, error, refetch } = useApi(
    "listEmailAddressCertificates",
    { Path: { EmailAddressNum: from?.EmailAddressNum ?? 0 } },
    { isOn: isAsked },
  );
  const of = (got: typeof data) => (from && got ? signerOf(from, got.data.Items) : null);
  return {
    signer: of(data),
    error,
    find: async () => of(data ?? (isAsked ? (await refetch({ cancelRefetch: false })).data : undefined)),
  };
}

/** Whether the practice sends Direct messages at all, and whether Send is one unless somebody says otherwise. */
export function directOf(
  { Prefs, ClinicPrefs }: Lists<"Prefs" | "ClinicPrefs">,
  ClinicNum: number | null | undefined,
): { isOn: boolean; isUsual: boolean } {
  const isOn = isPrefOn(Prefs, "ShowFeatureEhr");
  const own = ClinicPrefs.find(
    (one) => one.PrefName === "EmailDefaultSendPlatform" && !!ClinicNum && one.ClinicNum === ClinicNum,
  );
  return { isOn, isUsual: isOn && (own?.ValueString ?? prefOf(Prefs, "EmailDefaultSendPlatform")) === "Direct" };
}

/** Why an encrypted message couldn't be opened, as the API names it. */
export function whyClosed(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || error.code !== "cannot_decrypt") return undefined;
  return error.problem.errors?.find(({ field }) => field === "reason")?.code ?? error.problem.Reason ?? "";
}
/** The specification and the program name it differently. */
export const isUntrusted = (why: string | undefined): boolean =>
  why === "untrusted_sender" || why === "sender_not_trusted";

export const closedWords = (why: string): string =>
  isUntrusted(why)
    ? "Failed to trust sender because a valid certificate could not be located."
    : why === "no_certificate"
      ? "Decryption failed. None of the certificates held for the address it came to opens it."
      : "Decryption failed. It may have been encrypted for another certificate than the one held here.";
