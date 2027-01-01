// SPDX-License-Identifier: AGPL-3.0-or-later
// The look of a formatted message. It comes from outsiders and is treated as hostile, twice:
//
// 1. By the browser. It stands in a frame whose `sandbox` lets no script run, no form send and nothing of it lead this page elsewhere. The frame
//    has no address of its own, so the web server's policy for the page holds in it too: nothing is fetched from anywhere else.
//    `allow-same-origin` is there only so that this page can put the elements in, one by one. It gives the message nothing, as nothing of it runs.
// 2. By build.ts, which makes each element anew and only of what it names.
//
// Show Images also fetches the pictures that are on the web. They alone need a frame with an address, as the page's policy allows none: the web
// server's empty page, whose policy knows pictures and nothing else (away.ts). Until somebody presses it that frame isn't there.
//
// See docs/pages/email-compose.md, "A formatted message".
import { useEffect, useRef, useState } from "react";
import { ask } from "../../../../api/client";
import type { Schemas } from "../../../../api/types";
import { Button } from "../../../../ui/Button";
import { useAsk } from "../../../../ui/Dialog";
import styles from "../email.module.css";
import { askedAt, closeFrame, frameAddress, policyFor } from "./away";
import { type Built, build, type Picture } from "./build";
import { readMarkup } from "./markup";
import type { Inside } from "./mime";
import { pictureOf } from "./pictures";

/** No script, no form, no download, no other tab, no way to this page's address: each would need its own word here. */
const sandbox = "allow-same-origin";
const lowest = 120;
const highest = 1600;

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

const none: readonly never[] = [];

export function Formatted({
  html,
  inside = none,
  files = none,
  own,
  title = "The e-mail as it came",
}: {
  /** Another text takes the place of the one before, in the same frame. */
  html: string;
  /** The pictures that the message names, and the attachments that they were taken out into. */
  inside?: readonly Inside[] | undefined;
  files?: readonly Schemas["EmailAttach"][];
  /** The practice has written it: where its pictures are, by their names. They show at once. What came from outside names none of them. */
  own?: ((name: string) => Promise<Blob | null>) | undefined;
  title?: string;
}) {
  const question = useAsk();
  const frame = useRef<HTMLIFrameElement>(null);
  const filled = useRef<Document | null>(null);
  const pictures = useRef<Picture[]>([]);
  const links = useRef<Built["links"]>(new Map());
  const addresses = useRef(new Map<string, string>());
  const [count, setCount] = useState({ inside: 0, web: 0, asked: 0, isCut: false });
  const [shown, setShown] = useState<"no" | "fetching" | "yes">("no");
  const [missing, setMissing] = useState(0);
  const isPressed = useRef(false);
  /** The rule of the frame that fetches the pictures on the web. Null: the closed frame, which fetches none. */
  const [policy, setPolicy] = useState<string | null>(null);
  const [isAway, setAway] = useState(false);

  const measure = () => {
    const { current: one } = frame;
    const page = one?.contentDocument?.documentElement;
    if (!one || !page) return;
    one.style.height = "0px";
    // A wide one has a bar below it.
    const height = page.scrollHeight + (page.scrollWidth > page.clientWidth ? 20 : 0);
    one.style.height = `${Math.min(Math.max(height, lowest), highest)}px`;
  };
  const open = async (link: HTMLElement, to: string) => {
    const isWeb = /^https?:/i.test(to);
    const isSure = await question({
      title: isWeb ? `Open ${new URL(to).host}?` : "Open this link?",
      text: (
        <>
          <span className={styles.leads}>{to}</span>
          {isWeb
            ? "Whoever wrote the message chose where it leads. It opens in a tab of its own."
            : "It opens in another program of this computer."}
        </>
      ),
      yes: "Open",
      isCareful: true,
    });
    if (isSure) window.open(to, "_blank", "noopener,noreferrer");
    // Whoever came by the keyboard goes on from here.
    link.focus({ preventScroll: true });
  };
  const onTheWeb = () =>
    pictures.current.flatMap(({ kind, source }) => (kind === "web" ? (askedAt(source) ?? []) : []));
  const put = (doc: Document) => {
    const markup = readMarkup(html);
    const built = build(doc, markup);
    pictures.current = built.pictures;
    links.current = built.links;
    const of = (kind: Picture["kind"]) => pictures.current.filter((one) => one.kind === kind).length;
    setCount({ inside: of("inside"), web: of("web"), asked: onTheWeb().length, isCut: markup.isCut });
    setMissing(0);
    if (own || isPressed.current) void show();
    measure();
  };
  const fill = () => {
    const doc = frame.current?.contentDocument;
    // Some browsers give the frame another empty document once it has loaded.
    if (!doc?.body || filled.current === doc) return;
    // Before it has loaded, the frame for the web has another empty document, without its rules.
    if (policy !== null && !closeFrame(doc, policy)) return;
    filled.current = doc;
    put(doc);
    const press = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.<HTMLElement>("[role=link]");
      const to = link && links.current.get(link);
      if (!to) return;
      event.preventDefault();
      void open(link, to);
    };
    doc.addEventListener("click", press);
    // The middle one. The right one is for the browser's menu.
    doc.addEventListener("auxclick", (event) => {
      if (event.button === 1) press(event);
    });
    doc.addEventListener("keydown", (event) => {
      const { key } = event;
      if (key === "Enter") press(event);
      // Esc closes the panel from here too.
      if (key === "Escape") frame.current?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
  };
  const shownHtml = useRef(html);
  // biome-ignore lint/correctness/useExhaustiveDependencies: again only for another text
  useEffect(() => {
    if (shownHtml.current === html) return;
    shownHtml.current = html;
    if (filled.current) put(filled.current);
  }, [html]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each frame is filled once
  useEffect(() => {
    fill();
    let width = 0;
    const sizes = new ResizeObserver(([entry]) => {
      const now = entry?.contentRect.width ?? 0;
      if (now === width) return;
      width = now;
      measure();
    });
    if (frame.current) sizes.observe(frame.current);
    const { current: made } = addresses;
    return () => {
      sizes.disconnect();
      for (const address of made.values()) URL.revokeObjectURL(address);
      made.clear();
    };
  }, [policy]);

  const show = async () => {
    setShown("fetching");
    const { current: all } = pictures;
    // In the frame for the web a picture shows only by an address that the frame itself has made.
    const maker = (policy !== null && (filled.current?.defaultView as (Window & typeof globalThis) | null)) || window;
    const read = async (EmailAttachNum: number) => (await ask("getEmailAttachFile", { Path: { EmailAttachNum } })).data;
    let without = 0;
    for (const { element, kind, source } of all) {
      if (kind === "web") {
        const to = policy === null ? null : askedAt(source);
        if (!to) continue;
        element.addEventListener("load", measure);
        element.addEventListener("error", () => setMissing((before) => before + 1));
        element.referrerPolicy = "no-referrer";
        element.src = to.href;
      }
    }
    for (const { element, kind, source } of all) {
      if (kind === "web" || (kind === "folder" && !own)) continue;
      const file = addresses.current.has(source)
        ? null
        : await (kind === "folder" && own ? own(source) : pictureOf(source, inside, files, read)).catch(() => null);
      // Another text may stand there by now.
      if (!frame.current || pictures.current !== all) return;
      if (file) addresses.current.set(source, maker.URL.createObjectURL(new maker.Blob([file], { type: file.type })));
      const address = addresses.current.get(source);
      if (!address) {
        without++;
        continue;
      }
      element.addEventListener("load", measure);
      element.src = address;
    }
    setMissing((before) => before + without);
    setShown("yes");
  };
  const press = () => {
    isPressed.current = true;
    const web = onTheWeb();
    if (web.length === 0) return void show();
    setShown("fetching");
    setPolicy(policyFor(web));
  };
  const loaded = () => {
    fill();
    if (policy === null || filled.current === frame.current?.contentDocument) return;
    // The web server didn't give its empty page. Then the closed frame shows what came inside.
    setAway(true);
    setPolicy(null);
  };
  const refused = count.web - count.asked;

  return (
    <div className={styles.part}>
      {!own && count.inside + count.asked > 0 && shown !== "yes" && (
        <div className={styles.row}>
          <Button icon="imaging" busy={shown === "fetching"} onPress={press}>
            Show Images
          </Button>
          {count.asked > 0 && (
            <p className={`${styles.quiet} ${styles.rest}`}>
              {`It also fetches ${many(count.asked, "picture")} from the web. Whoever sent the message then learns that it was opened, when, and from which internet address.`}
            </p>
          )}
        </div>
      )}
      {missing > 0 && <p className={styles.quiet}>{`${many(missing, "picture")} can't be shown.`}</p>}
      {own && count.web > 0 && (
        <p className={styles.quiet}>
          {`${many(count.web, "picture")} on the web ${count.web === 1 ? "isn't" : "aren't"} fetched here. Whoever gets the message may see more.`}
        </p>
      )}
      {!own && refused > 0 && (
        <p className={styles.quiet}>
          {`${many(refused, "picture")} on the web ${refused === 1 ? "isn't" : "aren't"} fetched: only those at a public address with https are.`}
        </p>
      )}
      {isAway && <p className={styles.quiet}>The pictures on the web can't be fetched now.</p>}
      {count.isCut && <p className={styles.quiet}>The message is too long to show it all. Its text is whole.</p>}
      <iframe
        key={policy === null ? "closed" : "web"}
        ref={frame}
        className={styles.came}
        title={title}
        sandbox={sandbox}
        onLoad={loaded}
        // `credentialless`: none of the browser's cookies go along. React knows it, and its types do not yet.
        {...(policy !== null && { src: frameAddress, credentialless: true })}
      />
    </div>
  );
}
