// SPDX-License-Identifier: AGPL-3.0-or-later
// The languages that patients speak: three letters each, as the Windows app stores them, or a name of the practice's own.

// ISO 639-2, those that people speak today.
const all =
  "afr aka sqi amh ara hye asm aze bam eus bel ben bos bre bul mya cat ces zho hrv dan nld dzo eng est ewe fao fij fin fra ful kat deu ell guj hat hau haw heb hin hun isl ibo ind gle ita jpn jav kan kas kaz khm kin kor kur kir lao lav lin lit ltz mkd mlg msa mal mlt mri mar mon nep nor ori orm pan fas pol por pus que ron rus smo srp sna snd sin slk slv som spa sun swa swe tgl tgk tam tat tel tha bod tir ton tur tuk uig ukr urd uzb vie cym wol xho yid yor zul fil hmn";

const names = new Intl.DisplayNames("en-US", { type: "language", fallback: "none" });

/** Without one the word is the practice's own. */
function nameOf(code: string): string | undefined {
  if (!/^[a-z]{3}$/.test(code)) return undefined;
  try {
    return names.of(code);
  } catch {
    return undefined;
  }
}

export const languageName = (word: string): string => nameOf(word) ?? word;
export const isOwnWord = (word: string): boolean => nameOf(word) === undefined;
export const languagesIn = (value: string): readonly string[] => value.split(",").filter(Boolean);

export const allLanguages: readonly { value: string; text: string }[] = all
  .split(" ")
  .flatMap((value) => {
    const text = nameOf(value);
    return text ? [{ value, text }] : [];
  })
  .sort((one, other) => one.text.localeCompare(other.text, "en-US"));

const regions =
  "en-US en-CA fr-CA es-US es-MX es-ES es-PR en-GB en-IE en-AU en-NZ en-ZA en-IN fr-FR fr-BE fr-CH de-DE de-AT de-CH it-IT it-CH nl-NL nl-BE pt-BR pt-PT da-DK sv-SE nb-NO fi-FI is-IS pl-PL cs-CZ sk-SK hu-HU ro-RO bg-BG hr-HR el-GR tr-TR ru-RU uk-UA he-IL ar-SA ar-AE ar-EG hi-IN th-TH vi-VN zh-CN zh-TW ja-JP ko-KR";
const regionNames = new Intl.DisplayNames("en-US", { type: "language", languageDisplay: "standard" });
/** A language with a country, as Windows calls it: "English (United States)". */
export const cultures: readonly (readonly [value: string, text: string])[] = regions
  .split(" ")
  .map((value) => [value, regionNames.of(value) ?? value] as const)
  .sort(([, one], [, other]) => one.localeCompare(other, "en-US"));
