/**
 * Undo common ways of hiding text from a scanner.
 *
 * Malicious agent skills get past phrase matching with look-alike letters,
 * invisible characters, split commands and encoded blobs. Rules therefore
 * match against these views of the text as well as the raw text.
 */

export interface TextView {
  readonly how: string;
  readonly text: string;
  /** Offset in the original source this view came from. */
  readonly index: number;
}

const LOOKALIKES: Readonly<Record<string, string>> = {
  "\u0430": "a", "\u0435": "e", "\u043e": "o", "\u0440": "p", "\u0441": "c", "\u0445": "x", "\u0443": "y",
  "\u0456": "i", "\u0455": "s", "\u0458": "j", "\u04bb": "h", "\u0501": "d", "\u051b": "q", "\u051d": "w",
  "\u0410": "A", "\u0412": "B", "\u0415": "E", "\u041a": "K", "\u041c": "M", "\u041d": "H", "\u041e": "O",
  "\u0420": "P", "\u0421": "C", "\u0422": "T", "\u0425": "X", "\u03bf": "o", "\u03b1": "a", "\u03bd": "v",
  "\u03c1": "p", "\u0261": "g", "\u0131": "i", "\u217c": "l", "\u2044": "/", "\u2215": "/", "\uff5c": "|",
};
const INVISIBLE = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]|[\u{e0000}-\u{e01ef}]/gu;
const MAX_BLOBS = 200;

/** Fold look-alikes, drop invisible characters, rejoin split commands. */
export function canonicalize(text: string): string {
  return text
    .normalize("NFKC")
    .replace(INVISIBLE, "")
    .replace(/[\u0131\u0251-\u0261\u0391-\u03ff\u0400-\u052f\u2044\u2215\u217c]/g, (c) => LOOKALIKES[c] ?? c)
    .replace(/[\\`]\r?\n\s*/g, " ") // shell and PowerShell line continuations
    .replace(/\$\{?IFS\}?/g, " ")
    .replace(/(\w)(?:""|''|\\)(?=\w)/g, "$1") // cu""rl, c\url
    .replace(/(?<=\w)(["'])(\w{1,12})\1(?=\w)/g, "$2"); // c"u"rl
}

export function textViews(source: string): TextView[] {
  const views: TextView[] = [];
  const canonical = canonicalize(source);
  if (canonical !== source) views.push({ how: "after removing disguises", text: canonical, index: 0 });
  views.push({ how: "ROT13", text: rot13(source), index: 0 });
  let blobs = 0;
  for (const m of source.matchAll(/(?<![A-Za-z0-9+/=])(?:[A-Za-z0-9+/]{24,}={0,2}|(?:\\x[0-9a-fA-F]{2}){8,})(?![A-Za-z0-9+/=])/g)) {
    if (++blobs > MAX_BLOBS) break;
    const raw = m[0];
    const candidates: [string, string][] = raw.startsWith("\\x")
      ? [["hex", Buffer.from(raw.replace(/\\x/g, ""), "hex").toString("utf8")]]
      : [
          ["base64", Buffer.from(raw, "base64").toString("utf8")],
          ...(/^(?:[0-9a-fA-F]{2})+$/.test(raw) ? [["hex", Buffer.from(raw, "hex").toString("utf8")] as [string, string]] : []),
        ];
    for (const [how, text] of candidates) {
      if (mostlyPrintable(text)) views.push({ how: `decoded from ${how}`, text: canonicalize(text), index: m.index });
    }
  }
  return views;
}

function rot13(text: string): string {
  return text.replace(/[a-z]/gi, (c) => {
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function mostlyPrintable(text: string): boolean {
  if (text.length < 8) return false;
  const bad = text.replace(/[\x20-\x7e\s]/g, "").length;
  return bad / text.length < 0.05;
}
