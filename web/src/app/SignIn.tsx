// SPDX-License-Identifier: AGPL-3.0-or-later
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, type Session, type SignInWays, signIn, signInWays, signInWithWindows } from "../api/client";
import { Bar } from "../ui/Bar";
import { Button } from "../ui/Button";
import { ChoiceField, Fields, TextField } from "../ui/Field";
import { type KeyBinding, useKeys } from "../ui/keys";
import { Failed, Loading } from "../ui/States";
import { troubleOf } from "./problems";
import styles from "./SignIn.module.css";

const noKeys: readonly KeyBinding[] = [];

export const Brand = () => <h1 className={styles.brand}>Open PMS - Dental</h1>;

/**
 * Sign-in with the Windows account: without a question where the browser can show it, otherwise with name and password. The password goes to
 * the web server and nowhere else, and is forgotten here as soon as it is sent.
 */
export function SignIn({
  reason,
  last,
  asksWindows,
  onSignedIn,
}: {
  /** Why one has to sign in again. */
  reason?: string | undefined;
  /** Who was here, when the page under the cover is theirs. */
  last?: Session["User"] | undefined;
  /** Not after somebody has locked the page or logged off. */
  asksWindows: boolean;
  onSignedIn: (session: Session) => void;
}) {
  // The page under the cover hears no key.
  useKeys(noKeys, true);
  const [ways, setWays] = useState<SignInWays | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [isBusy, setBusy] = useState(false);
  const [name, setName] = useState(last?.UserName ?? "");
  const [password, setPassword] = useState("");
  const passwordField = useRef<HTMLInputElement>(null);
  const done = useRef(onSignedIn);
  done.current = onSignedIn;

  const begin = useCallback(async () => {
    setError(null);
    try {
      const now = await signInWays();
      if (asksWindows && now.Ways.includes("Windows")) {
        try {
          done.current(await signInWithWindows());
          return;
        } catch (fault) {
          // 401: the browser has no Windows account to show. That is no fault, the form follows.
          if (!(fault instanceof ApiError) || fault.status !== 401) throw fault;
        }
      }
      setWays(now);
    } catch (fault) {
      setError(fault);
    }
  }, [asksWindows]);
  useEffect(() => void begin(), [begin]);

  const attempt = async (how: () => Promise<Session>) => {
    setBusy(true);
    setError(null);
    try {
      done.current(await how());
    } catch (fault) {
      setError(fault);
      setBusy(false);
      passwordField.current?.focus();
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isBusy || !name || !password) return;
    setPassword("");
    void attempt(() => signIn({ UserName: name, Password: password }));
  };

  const trouble = error === null ? undefined : troubleOf(error);
  return (
    <main className={styles.screen}>
      <div className={styles.box}>
        <Brand />
        {reason && <p role="status">{reason}</p>}
        {ways ? (
          <>
            {trouble && (
              <Bar kind="danger">
                <strong>{trouble.title}.</strong> {trouble.text}
              </Bar>
            )}
            {ways.Ways.includes("Form") && (
              <form onSubmit={submit} className={styles.form}>
                <Fields>
                  {ways.IsNameTyped || ways.Users.length === 0 ? (
                    <TextField label="User" value={name} onChange={setName} />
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
                    ref={passwordField}
                    label="Password"
                    type="password"
                    hint="The one of your Windows account."
                    value={password}
                    onChange={setPassword}
                  />
                </Fields>
                <div className={styles.buttons}>
                  {ways.Ways.includes("Windows") && (
                    <Button onPress={() => void attempt(signInWithWindows)}>Use this computer's Windows account</Button>
                  )}
                  <Button kind="primary" type="submit" busy={isBusy}>
                    Sign in
                  </Button>
                </div>
              </form>
            )}
            {ways.Ways.includes("Trial") && (
              <section className={styles.form} aria-label="Trial users">
                <p>This is a trial with made-up patients. Choose who you are.</p>
                <div className={styles.people}>
                  {ways.Users.map((user) => (
                    <Button
                      key={user.UserNum}
                      icon="person"
                      onPress={() => void attempt(() => signIn({ UserNum: user.UserNum }))}
                    >
                      {user.UserName}
                    </Button>
                  ))}
                </div>
              </section>
            )}
            {last && (
              <p className={styles.note}>
                If somebody else signs in, what {last.UserName} has typed and not saved is gone.
              </p>
            )}
          </>
        ) : trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={() => void begin()}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading>Looking for your Windows account</Loading>
        )}
      </div>
    </main>
  );
}
