// SPDX-License-Identifier: AGPL-3.0-or-later
// A box for a signature on the paper. It opens a larger one to sign in, where another person can sign in for this signature alone. After
// SheetSignatureSigners and FormSheetFillEdit of the Windows app.
import { useEffect, useRef, useState } from "react";
import { useSigner } from "../../../app/Signer";
import { useSession } from "../../../app/session";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { SignatureBox, type Stroke, signatureSize } from "../../../ui/SignatureBox";
import type { BoxState, Signing } from "./draft";
import styles from "./Fill.module.css";

export interface BoxRules {
  name: string;
  allowsElectronic: boolean;
  isForProviders: boolean;
  /** A patient has the page: nobody signs by a button, and nobody else signs in. */
  isInHand?: boolean;
  /** What an empty one says, when that isn't "Sign here". */
  empty?: string | undefined;
}

const lineOf = (stroke: Stroke): string => {
  const [first] = stroke;
  if (!first) return "";
  // A dot is a line to itself.
  return `M${(stroke.length > 1 ? stroke : [first, first]).map((point) => point.join(" ")).join("L")}`;
};

/** What was signed here just now, small. */
export const Strokes = ({ strokes }: { strokes: readonly Stroke[] }) => (
  <svg viewBox={`0 0 ${signatureSize.width} ${signatureSize.height}`} aria-hidden="true" className={styles.strokes}>
    {strokes.map((stroke, at) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: the strokes of one signature never change their order
      <path key={at} d={lineOf(stroke)} />
    ))}
  </svg>
);

export function SignField({
  rules,
  state,
  stored,
  why,
  isProvider,
  count,
  onSign,
}: {
  rules: BoxRules;
  state: BoxState;
  /** When and by whom, of a stored signature. */
  stored: string;
  /** Why nobody can sign here now. */
  why: string | undefined;
  isProvider: (UserNum: number) => boolean;
  /** One more with each save that is done: then the other person's sign-in has ended. */
  count: number;
  onSign: (signing: Signing | null) => void;
}) {
  const { User } = useSession().session;
  const [isOpen, setOpen] = useState(false);
  const other = useSigner(() => onSign(null));
  const { used } = other;
  const before = useRef(count);
  useEffect(() => {
    if (before.current === count) return;
    before.current = count;
    used();
  }, [count, used]);

  const who = other.signer?.User ?? User;
  const noProvider = other.signer
    ? "This signature box is restricted to providers, and the selected user is not linked to a provider."
    : "This signature box is restricted to providers, and you are not linked to a provider.";
  const whyNot = rules.isForProviders && !isProvider(who.UserNum) ? noProvider : undefined;
  const now = state.is === "new" ? state.signing : null;
  const sign = (strokes: readonly Stroke[], isElectronic = false) =>
    onSign({ strokes, isElectronic, isCleared: false, signer: other.signer });
  const words =
    state.is === "stored"
      ? state.isValid === false
        ? "Invalid signature: something was changed after it"
        : stored
      : now?.isElectronic
        ? `Signed electronically by ${who.UserName}, not saved yet`
        : now
          ? "Signed, not saved yet"
          : state.is === "going"
            ? "The signature goes when you save. Sign here"
            : (rules.empty ?? "Sign here");
  /** Whoever works here signs; in any other box it may be the patient. */
  const isStaff = !rules.isInHand && (rules.allowsElectronic || rules.isForProviders);
  const done = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className={styles.sign}
        data-state={state.is}
        aria-label={`${rules.name}: ${words}`}
        aria-disabled={why ? true : undefined}
        title={why}
        onClick={() => !why && setOpen(true)}
      >
        {now && now.strokes.length > 0 ? <Strokes strokes={now.strokes} /> : <span>{words}</span>}
      </button>
      {isOpen && (
        <Dialog
          title={rules.name}
          onClose={done}
          buttons={
            <Button kind="primary" isFirst onPress={done}>
              {rules.isInHand ? "Back to the form" : "Done"}
            </Button>
          }
        >
          <div className={styles.signing}>
            <SignatureBox
              label={isStaff ? `Signer: ${who.UserName}` : "Please sign here"}
              strokes={now?.strokes ?? []}
              about={state.is === "empty" || state.is === "going" ? undefined : words}
              why={whyNot}
              onChange={(strokes) => (strokes.length > 0 ? sign(strokes) : onSign(null))}
              onClear={
                now?.isElectronic
                  ? () => onSign(null)
                  : state.is === "stored"
                    ? () => onSign({ strokes: [], isElectronic: false, isCleared: true, signer: null })
                    : undefined
              }
              actions={isStaff && <Button onPress={other.open}>Change User</Button>}
            />
            {other.form}
            {!rules.isInHand && (rules.allowsElectronic || other.signer) && (
              <div className={styles.line}>
                {rules.allowsElectronic && (
                  <Button why={whyNot} onPress={() => sign([], true)}>
                    Sign electronically
                  </Button>
                )}
                {other.signer && (
                  <Button kind="subtle" onPress={other.clear}>
                    {`Back to ${User.UserName}`}
                  </Button>
                )}
              </div>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
