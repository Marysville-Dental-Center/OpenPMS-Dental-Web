// SPDX-License-Identifier: AGPL-3.0-or-later
// Scanning from a scanner in the network: requests of the web server's own, `/app/scanners` and `/app/scans` (docs/web-server.md, "Scanners and
// printers in the network"). The pages are in the web server's memory, for this session alone, until they are filed.
import { ApiError, currentSession, send } from "./client";
import type { Schemas } from "./types";

export interface ListedScanner {
  Id: string;
  Name: string;
  IsEncrypted: boolean;
  /** The computers for which it is the first one. */
  FirstFor: readonly string[];
}

export type ScanColor = "BlackAndWhite" | "Gray" | "Color";
/** One way to draw in pages, and what the scanner can do with it. */
export interface ScanSource {
  Source: "Glass" | "Feeder";
  IsBothSides: boolean;
  Colors: readonly { Color: ScanColor; Resolutions: readonly number[] }[];
}

export interface ScanWanted {
  Source: ScanSource["Source"];
  IsBothSides: boolean;
  Resolution: number;
  Color: ScanColor;
  Size: "Letter" | "Legal" | "A4";
  /** The scan that gets the new pages. */
  ScanId?: string;
}

export interface Scan {
  ScanId: string;
  /** How many have come. They stay when it stops. */
  Pages: number;
  Is: "Running" | "Done" | "Stopped" | "Filed";
  /** With `Stopped`: why, by its name and in words. */
  Reason?: string;
  Title?: string;
  /** With `Filed`. */
  DocNum?: number;
}

export interface Filing {
  PatNum: number;
  DocCategory: number;
  Description: string;
  ImgType: Extract<Schemas["ImageType"], "Document" | "Radiograph" | "Photo">;
  /** In the order of the document. What isn't named is dropped. `Turned`: degrees to the right. */
  Pages: readonly { Number: number; Turned: number }[];
}

interface Reading {
  signal?: AbortSignal;
  /** The page looks by itself. */
  background?: boolean;
}

const at = (scan: string, what = "") => `/app/scans/${encodeURIComponent(scan)}${what}`;
const secret = () => currentSession()?.CsrfToken;

export async function readScanners(options: Reading): Promise<readonly ListedScanner[]> {
  return (await (await send("GET", "/app/scanners", undefined, options, undefined)).json()).Scanners;
}

/** The scanner itself is asked each time, and some take long to wake. */
export async function readScanSources(scanner: string, options: Reading): Promise<readonly ScanSource[]> {
  const answer = await send("GET", `/app/scanners/${encodeURIComponent(scanner)}`, undefined, options, undefined);
  return (await answer.json()).Sources;
}

/** Answers at once. What the scanner says to it comes as the end of the scan. */
export async function beginScan(scanner: string, wanted: ScanWanted): Promise<string> {
  const address = `/app/scanners/${encodeURIComponent(scanner)}/scan`;
  return (await (await send("POST", address, wanted, {}, secret())).json()).ScanId;
}

export async function readScan(scan: string, options: Reading): Promise<Scan> {
  return (await send("GET", at(scan), undefined, options, undefined)).json();
}

/** Counted from 1, as they came. */
export async function readScanPage(scan: string, number: number, options: Reading): Promise<Blob> {
  return (await send("GET", at(scan, `/pages/${number}`), undefined, options, undefined)).blob();
}

export async function stopScan(scan: string): Promise<void> {
  await send("POST", at(scan, "/stop"), undefined, {}, secret());
}

/** The same again gives the same document, so after a lost answer it may be sent once more, unchanged. */
export async function fileScan(scan: string, filing: Filing): Promise<number> {
  return (await (await send("POST", at(scan, "/file"), filing, {}, secret())).json()).DocNum;
}

/** The pages are gone then. */
export async function dropScan(scan: string): Promise<void> {
  await send("DELETE", at(scan), undefined, {}, secret());
}

/** With the refusal `scan_open`: the pages of this session that aren't filed yet. */
export const openScanIn = (error: unknown): string | undefined =>
  error instanceof ApiError && error.code === "scan_open" ? (error.problem as { ScanId?: string }).ScanId : undefined;

const listeners = new Set<(scan: Scan) => void>();

/** Hears how far the scans of this session are, from the stream of events. */
export function onScan(tell: (scan: Scan) => void): () => void {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

/** For the stream alone. */
export const tellScan = (scan: Scan): void => {
  for (const tell of listeners) tell(scan);
};
