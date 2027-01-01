// SPDX-License-Identifier: AGPL-3.0-or-later
// The signature of the chosen row: the one it has, or a new one, also of a second person who signs in for it.
import type { ChangeOfUser } from "../../app/Signer";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { SignatureBox } from "../../ui/SignatureBox";
import type { Lists } from "./lists";
import styles from "./Ortho.module.css";
import { whenShown } from "./VisitTable";
import { type Change, cleared, signed, type Visit } from "./visits";

export function SignCard({
  visit,
  change,
  lists,
  user,
  signer,
  why,
  onChange,
}: {
  visit: Visit | null;
  change: Change | undefined;
  lists: Lists;
  /** Who is signed in. */
  user: { UserNum: number; UserName: string };
  signer: ChangeOfUser;
  /** Why this row can't be changed. */
  why: string | undefined;
  onChange: (how: (before: Change | undefined) => Change) => void;
}) {
  const who = signer.signer?.User ?? user;
  const isOnlyProviders = lists.isOn("NotesProviderSignatureOnly") && !lists.user(who.UserNum)?.ProvNum;
  const hasStored = Boolean(visit?.isSigned && !change?.isCleared);
  const by = lists.user(visit?.UserNum)?.UserName ?? "somebody";
  const isTyped = Object.keys(change?.values ?? {}).length > 0;
  // Somebody else's signature isn't written over by chance.
  const isOthers = hasStored && !signer.signer && visit?.UserNum !== user.UserNum;
  const blocked =
    visit === null
      ? "Choose a row first."
      : (why ??
        (change?.isDeleted
          ? "This row is deleted with Save."
          : isOnlyProviders
            ? "Only providers can sign here."
            : undefined));
  const about = !hasStored
    ? undefined
    : isTyped
      ? `Signed by ${by}. You have changed the row since, so that signature doesn't fit it any more.`
      : visit?.fits === false
        ? `Signed by ${by}. The row was changed after that, so the signature doesn't fit it any more.`
        : `Signed by ${by}`;
  return (
    <Card title={visit ? `Signature of ${whenShown(visit)}` : "Signature"}>
      <div className={styles.sign}>
        <SignatureBox
          label={`Signer: ${who.UserName}`}
          strokes={change?.strokes ?? []}
          onChange={(strokes) => onChange((before) => signed(before, strokes, signer.signer ? who.UserNum : null))}
          about={about}
          onClear={hasStored && !blocked ? () => onChange(cleared) : undefined}
          why={
            blocked ??
            (isOthers
              ? `Signed by ${by}${visit?.fits === false ? ", and the row was changed after that" : ""}. With Change User you sign it in their place.`
              : undefined)
          }
          actions={
            visit &&
            !why && <Button onPress={signer.open}>{signer.signer ? "Change User again" : "Change User"}</Button>
          }
        />
        {signer.form}
        <p className={styles.quiet}>A signature is for the row as it is: what is typed after it makes it invalid.</p>
      </div>
    </Card>
  );
}
