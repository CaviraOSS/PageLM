// Code points the standard Helvetica font (WinAnsi) can encode: ASCII and control
// characters, Latin-1, and the CP1252 extras that sit in 0x80-0x9F. pdf-lib throws
// on anything else, so only those are dropped.
const UNENCODABLE =
  /[^\x00-\x7F\xA0-\xFF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]/g

export function sanitizeText(s: string) {
  if (!s) return ""
  return s
    .normalize("NFC")
    .replace(/\u2192/g, "->")
    .replace(/\u00b2/g, "^2")
    .replace(/\u00b3/g, "^3")
    .replace(UNENCODABLE, "")
}
