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
 * In this browser the Windows account has worked before. Only then does the page ask for it by itself: elsewhere the browser might open a
 * window of its own for name and password, before ours. It says nothing about anybody.
 */
const mark = "openpms-windows-works";
const hasWorked = () => localStorage.getItem(mark) !== null;
function note(works: boolean) {
  if (works) localStorage.setItem(mark, "1");
  else localStorage.removeItem(mark);
}

/** One Windows account may have several users of Open PMS. Then one is chosen, and the same is sent again with that one. */
interface Choice {
  users: SignInWays["Users"];
  take: (UserNum?: number) => Promise<Session>;
}

async function withWindows(userNum?: number): Promise<Session> {
  const session = await signInWithWindows(userNum);
  note(true);
  return session;
}

/**
 * Sign-in with the Windows account: without a question where the browser can show it, otherwise with name and password. The password goes to
 * the web server and nowhere else, and is forgotten here as soon as it is sent, or the user is chosen.
 */
export function SignIn({
  reason,
  last,
  asksWindows,
  isForStaff = false,
  onSignedIn,
}: {
  /** Why one has to sign in again. */
  reason?: string | undefined;
  /** Who was here, when the page under the cover is theirs. */
  last?: Session["User"] | undefined;
  /** Not after somebody has locked the page or logged off. */
  asksWindows: boolean;
  /** A patient may hold it: whoever signs in says who they are with a password, and not with the account that this computer has anyway. */
  isForStaff?: boolean;
  onSignedIn: (session: Session) => void;
}) {
  // The page under the cover hears no key.
  useKeys(noKeys, "closed");
  const [ways, setWays] = useState<SignInWays | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [isBusy, setBusy] = useState(false);
  const [name, setName] = useState(last?.UserName ?? "");
  const [password, setPassword] = useState("");
  const passwordField = useRef<HTMLInputElement>(null);
  const done = useRef(onSignedIn);
  done.current = onSignedIn;

  const [choice, setChoice] = useState<Choice | null>(null);

  const failed = useCallback((fault: unknown, take: Choice["take"]) => {
    const isOfSeveral = fault instanceof ApiError && fault.code === "several_users";
    const users = isOfSeveral ? fault.problem.Users : undefined;
    if (users) setChoice({ users, take });
    else setError(fault);
  }, []);
  const begin = useCallback(async () => {
    setError(null);
    try {
      const now = await signInWays();
      if (asksWindows && now.Ways.includes("Windows") && hasWorked()) {
        try {
          done.current(await withWindows());
          return;
        } catch (fault) {
          if (!(fault instanceof ApiError)) throw fault;
          // The browser has no Windows account to show. That is no fault, the form follows.
          if (fault.code === "no_windows_account") note(false);
          else failed(fault, withWindows);
        }
      }
      setWays(now);
    } catch (fault) {
      setError(fault);
    }
  }, [asksWindows, failed]);
  useEffect(() => void begin(), [begin]);

  const attempt = async (how: (UserNum?: number) => Promise<Session>, chosen?: number) => {
    setBusy(true);
    setError(null);
    setChoice(null);
    try {
      done.current(await how(chosen));
    } catch (fault) {
      failed(fault, how);
      setBusy(false);
      passwordField.current?.focus();
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isBusy || !name || !password) return;
    setPassword("");
    void attempt((UserNum) =>
      signIn({ UserName: name, Password: password, ...(UserNum !== undefined && { UserNum }) }),
    );
  };

  const trouble = error === null ? undefined : troubleOf(error);
  const hasForm = ways?.Ways.includes("Form") ?? false;
  const hasWindows = (ways?.Ways.includes("Windows") ?? false) && !(isForStaff && hasForm);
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
            {choice && (
              <section className={styles.form} aria-label="Who are you?">
                <p role="status">This Windows account has several users. Choose who you are now.</p>
                <div className={styles.people}>
                  {choice.users.map((user) => (
                    <Button key={user.UserNum} icon="person" onPress={() => void attempt(choice.take, user.UserNum)}>
                      {user.UserName}
                    </Button>
                  ))}
                  <Button kind="subtle" onPress={() => setChoice(null)}>
                    None of these
                  </Button>
                </div>
              </section>
            )}
            {!choice && hasWindows && !hasForm && (
              <Button kind="primary" busy={isBusy} onPress={() => void attempt(withWindows)}>
                Use this computer's Windows account
              </Button>
            )}
            {!choice && hasForm && (
              <form onSubmit={submit} className={styles.form}>
                <Fields>
                  {ways.IsNameTyped || ways.Users.length === 0 ? (
                    <TextField label="Windows account" value={name} onChange={setName} />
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
                  {hasWindows && (
                    <Button onPress={() => void attempt(withWindows)}>Use this computer's Windows account</Button>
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
          <Loading>Looking for the ways to sign in</Loading>
        )}
      </div>
    </main>
  );
}
