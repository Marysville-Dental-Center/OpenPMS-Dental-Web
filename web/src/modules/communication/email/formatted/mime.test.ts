// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { cleaned, readCame } from "./mime";

const lines = (...all: string[]) => all.join("\r\n");
/** As the API keeps it: each letter is a byte. */
const bytes = (text: string) => String.fromCharCode(...new TextEncoder().encode(text));

test("the formatted part, the text and the pictures inside, through several levels", () => {
  const came = readCame(
    lines(
      "From: lab@example.com",
      "Content-Type: multipart/mixed;",
      ' boundary="out;er"',
      "",
      "For old programs",
      "--out;er",
      "Content-Type: multipart/related; boundary=in",
      "",
      "--in",
      "Content-Type: multipart/alternative; boundary=alt",
      "",
      "--alt",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: quoted-printable",
      "",
      "Gr=C3=BC=C3=9Fe",
      "--alt",
      "Content-Type: text/html; charset=iso-8859-1",
      "Content-Transfer-Encoding: quoted-printable",
      "",
      '<p class=3D"a">Gr=FC=DFe</p>=',
      "<p>Ines</p>",
      "--alt--",
      "--in",
      'Content-Type: image/png; name="=?utf-8?Q?R=C3=B6ntgen.png?="',
      "Content-ID: <one@example.com>",
      "Content-Disposition: inline",
      "Content-Transfer-Encoding: base64",
      "",
      "",
      "--in--",
      "--out;er",
      "Content-Type: text/html; name=page.html",
      "Content-Disposition: attachment",
      "",
      "<p>A file</p>",
      "--out;er--",
      "after",
    ),
  );
  expect(came).toEqual({
    html: '<p class="a">Grüße</p><p>Ines</p>',
    text: "Grüße",
    pictures: [{ id: "one@example.com", name: "Röntgen.png", content: "" }],
    isEncrypted: false,
  });
});

test("letters by their charset, also one that isn't the true one", () => {
  const html = (head: string, body: string) => readCame(`Content-Type: text/html${head}\n\n${body}`).html;
  expect(html("; charset=utf-8", bytes("Zoë"))).toBe("Zoë");
  expect(html("; charset=utf-8", "Zoë")).toBe("Zoë");
  expect(html("; charset=no-such", bytes("Zoë"))).toBe("Zoë");
  expect(html("", "Zoë €")).toBe("Zoë €");
  expect(html("; charset=windows-1252\nContent-Transfer-Encoding: base64", btoa("\x93Zo\xeb\x94"))).toBe("“Zoë”");
});

test("a message without a formatted part, an encrypted one, and broken ones", () => {
  expect(readCame("Subject: Hi\n\nHello").html).toBeNull();
  expect(readCame("Subject: Hi\n\nHello").text).toBe("Hello");
  expect(readCame("Content-Type: application/pkcs7-mime; name=smime.p7m\n\nMIIB").isEncrypted).toBe(true);
  for (const raw of [
    "",
    "x",
    "Content-Type: multipart/mixed\n\n--\n",
    "Content-Type: multipart/mixed; boundary=a\n\n--a",
  ])
    expect(readCame(raw).html).toBeNull();
  const nested = "Content-Type: multipart/mixed; boundary=a\n\n--a\n".repeat(3000);
  expect(readCame(nested).html).toBeNull();
});

test("a file's name has no folders and nothing that a name can't hold", () => {
  expect(cleaned("..\\..\\x.bat")).toBe("x.bat");
  expect(cleaned("/etc/a:b?.png")).toBe("a_b_.png");
  const coded = "Content-Type: image/png; name*0*=utf-8''R%C3%B6; name*1=ntgen.png\nContent-ID: a\n\n";
  expect(readCame(coded).pictures).toEqual([{ id: "a", name: "Röntgen.png", content: "" }]);
});
