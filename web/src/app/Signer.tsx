// SPDX-License-Identifier: AGPL-3.0-or-later
// Change User at a box for a signature: a second person signs in for one save, a dentist under a hygienist's note. Who is signed in stays so,
// and everything but the signature is theirs (docs/web-server.md, "A second person").
import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { ApiError, endSigner, type Signer, type SignInWays, signInSigner, signInWays } from "../api/client";
import { Bar } from "../ui/Bar";
import { Button } from "../ui/Button";
import { ChoiceField, TextField } from "../ui/Field";
import { Loading } from "../ui/States";
import { troubleOf } from "./problems";
import styles from "./Signer.module.css";

type How = Parameters<typeof signInSigner>[0];

export interface SignerFormProps {
  ways: SignInWays;
  /** Checks who it is. What it throws is said here. */
  onSignIn: (how: How) => Promise<void>;
  onCancel: () => void;
}

/** The small sign-in itself. The password goes out with the request, and is forgotten here before the answer. */
export function SignerForm({ ways, onSignIn, onCancel }: SignerFormProps) {
  const id = useId();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** One Windows account may have several users. Then one is chosen, and the same is sent again with that one. */
  const [choice, setChoice] = useState<{ users: SignInWays["Users"]; take: (UserNum: number) => void } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  const attempt = async (how: How) => {
    setBusy(true);
    setError(null);
    setChoice(null);
    try {
      await onSignIn(how);
    } catch (fault) {
      setBusy(false);
      const users = fault instanceof ApiError && fault.code === "several_users" ? fault.problem.Users : undefined;
      if (users) setChoice({ users, take: (UserNum) => void attempt({ ...how, UserNum }) });
      else setError(fault);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (isBusy || !name || !password) return;
    setPassword("");
    void attempt({ UserName: name, Password: password });
  };
  const people = choice?.users ?? (ways.Ways.includes("Trial") ? ways.Users : []);
  const pick = choice?.take ?? ((UserNum: number) => void attempt({ UserNum }));
  const trouble = error === null ? null : troubleOf(error);
  return (
    <form className={styles.form} aria-labelledby={id} onSubmit={submit}>
      <strong id={id}>{choice ? "Who are you?" : "Change User"}</strong>
      {trouble && (
        <Bar kind="danger">
          <strong>{trouble.title}.</strong> {trouble.text}
        </Bar>
      )}
      {!choice && ways.Ways.includes("Form") && (
        <>
          {ways.IsNameTyped || ways.Users.length === 0 ? (
            <TextField ref={field} label="Windows account" value={name} onChange={setName} />
          ) : (
            <ChoiceField
              label="User"
              value={name}
              onChange={setName}
              choices={[
                { value: "", text: "" },
                ...ways.Users.map((user) => ({ value: user.UserName, text: user.UserName })),
              ]}
            />
          )}
          <TextField
            label="Password"
            type="password"
            hint="The one of your Windows account."
            value={password}
            onChange={setPassword}
          />
        </>
      )}
      {people.length > 0 && (
        <div className={styles.line}>
          {people.map((user) => (
            <Button key={user.UserNum} icon="person" busy={isBusy} onPress={() => pick(user.UserNum)}>
              {user.UserName}
            </Button>
          ))}
        </div>
      )}
      <div className={styles.line}>
        {!choice && ways.Ways.includes("Form") && (
          <Button kind="primary" type="submit" busy={isBusy}>
            Sign in
          </Button>
        )}
        <Button onPress={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

const notYet = "This web server can't sign in a second person yet. Sign in as that person, or sign in the Windows app.";

export interface ChangeOfUser {
  /** Who signs, for `signers` of a save. `null`: who is signed in. */
  signer: Signer | null;
  /** Opens the small sign-in. */
  open: () => void;
  /** They don't sign after all. */
  clear: () => void;
  /** The save is done: with it the web server has ended their sign-in. */
  used: () => void;
  /** Stands where the box for the signature is. Nothing while it is closed. */
  form: ReactNode;
}

/** `onChange`: another person signs now, so what was signed before in this box is gone. */
export function useSigner(onChange?: (signer: Signer | null) => void): ChangeOfUser {
  const [signer, setSigner] = useState<Signer | null>(null);
  const [is, setIs] = useState<"closed" | "asking" | { ways: SignInWays } | { error: unknown } | "notYet">("closed");
  const now = useRef<Signer | null>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const isHere = useRef(true);

  const take = useCallback((next: Signer | null, isUsed = false) => {
    const before = now.current;
    now.current = next;
    // When the server can't be told, it ends by itself after a few minutes.
    if (before && !isUsed) endSigner(before).catch(() => {});
    setSigner(next);
    if (before !== next) change.current?.(next);
  }, []);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      if (now.current) endSigner(now.current).catch(() => {});
      now.current = null;
    };
  }, []);

  const open = useCallback(() => {
    setIs("asking");
    signInWays().then(
      (ways) => setIs((before) => (before === "asking" ? (ways.HasSigners ? { ways } : "notYet") : before)),
      (error: unknown) => setIs((before) => (before === "asking" ? { error } : before)),
    );
  }, []);
  const close = () => setIs("closed");
  const signIn = async (how: How) => {
    const next = await signInSigner(how);
    // Somebody has gone elsewhere meanwhile: nobody is left signed in for nothing.
    if (!isHere.current) {
      endSigner(next).catch(() => {});
      return;
    }
    take(next);
    setIs("closed");
  };
  let form: ReactNode = null;
  if (is === "asking") form = <Loading>Looking for the ways to sign in</Loading>;
  else if (is === "notYet")
    form = (
      <Bar kind="info" onClose={close}>
        {notYet}
      </Bar>
    );
  else if (is !== "closed" && "ways" in is) form = <SignerForm ways={is.ways} onSignIn={signIn} onCancel={close} />;
  else if (is !== "closed") {
    const { title, text } = troubleOf(is.error);
    form = (
      <Bar kind="danger" onClose={close} actions={<Button onPress={open}>Retry</Button>}>
        <strong>{title}.</strong> {text}
      </Bar>
    );
  }
  return {
    signer,
    open,
    clear: useCallback(() => take(null), [take]),
    used: useCallback(() => take(null, true), [take]),
    form,
  };
}
