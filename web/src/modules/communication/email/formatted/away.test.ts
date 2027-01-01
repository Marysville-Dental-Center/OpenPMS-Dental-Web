// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { askedAt, policyFor } from "./away";

const own = "pms.office.example";
const at = (source: string, name = own) => askedAt(source, name)?.href ?? null;

test("a picture is asked for at a public name, with https", () => {
  expect(at("https://news.example.com/a.png?x=1")).toBe("https://news.example.com/a.png?x=1");
  expect(at("//news.example.com/a.png")).toBe("https://news.example.com/a.png");
  expect(at("HTTPS://News.Example.com:443/a")).toBe("https://news.example.com/a");
  expect(at("https://bücher.example/a")).toBe("https://xn--bcher-kva.example/a");
});

test("none is asked for without https, at another port, with a name or password, or at no public name", () => {
  for (const source of [
    "http://news.example.com/a.png",
    "https://news.example.com:8443/a",
    "https://ann@news.example.com/a",
    "https://ann:x@news.example.com/a",
    "https://news.example.com@10.0.0.1/a",
    "https://10.0.0.1/a",
    "https://8.8.8.8/a",
    "https://2130706433/a",
    "https://0x7f.1/a",
    "https://0177.0.0.1/a",
    "https://127。0。0。1/a",
    "https://[::1]/a",
    "https://[::ffff:10.0.0.1]/a",
    "https://localhost/a",
    "https://a.localhost/a",
    "https://printer/a",
    "https://printer.local/a",
    "https://PRINTER.LAN/a",
    "https://nas.home.arpa/a",
    "https://a.internal/a",
    "https://a.corp/a",
    "https://news.example.com./a",
    "https://*.example.com/a",
    "https://a;b.example.com/a",
    "https://a'b.example.com/a",
    "https:///a",
    "https://",
    "/app/session",
    "a.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "file:///C:/a.png",
    "ftp://news.example.com/a",
    "blob:https://news.example.com/1",
  ])
    expect(at(source), source).toBeNull();
});

test("nothing is asked of the practice's own names", () => {
  for (const source of ["https://pms.office.example/a", "https://api.office.example/a", "https://office.example/a"])
    expect(at(source), source).toBeNull();
  expect(at("https://a.b.office.example/a")).toBeNull();
  expect(at("https://notoffice.example/a")).not.toBeNull();
  // What stands above a name of two parts is everybody's.
  expect(at("https://news.com/a", "office.com")).not.toBeNull();
  expect(at("https://pms.office.com/a", "office.com")).toBeNull();
  // A name of one part, or an address.
  expect(at("https://news.example.com/a", "server")).not.toBeNull();
  expect(at("https://news.example.com/a", "192.168.1.5")).not.toBeNull();
});

test("the frame's rule names the places of these pictures, each once, and nothing else", () => {
  const all = ["https://a.example/1", "https://a.example/2?;img-src%20*", "//b.example/;script-src *"];
  expect(policyFor(all.map((one) => askedAt(one, own) as URL))).toBe(
    "default-src 'none'; img-src blob: https://a.example https://b.example; base-uri 'none'; form-action 'none'",
  );
});
