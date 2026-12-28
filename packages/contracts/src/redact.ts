// Default redaction applied before anything target-supplied is stored.
const SENSITIVE_PARAM = /token|key|secret|auth|pass|pwd|sig|session|sid|code|jwt|email|credential/i;
export const REDACTED = "REDACTED";

export function redactUrl(value: string): string {
  if (value.startsWith("data:")) return `${value.slice(0, Math.max(5, value.indexOf(",")))},${REDACTED}`;
  if (!URL.canParse(value)) return value.slice(0, 2048);
  const url = new URL(value);
  url.username = "";
  url.password = "";
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (SENSITIVE_PARAM.test(name)) url.searchParams.set(name, REDACTED);
  }
  return url.toString().slice(0, 2048);
}

const PATTERNS: readonly [RegExp, string][] = [
  [/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, REDACTED],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, `$1 ${REDACTED}`],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, REDACTED],
  [/\b((?:password|passwd|token|secret|api[-_]?key)["']?\s*[:=]\s*)["']?[^\s"'&,;]+/gi, `$1${REDACTED}`],
  [/https?:\/\/[^\s"')]+/g, "$URL"],
];

/** For free text such as console messages and error strings. */
export function redactText(value: string): string {
  return PATTERNS.reduce(
    (text, [pattern, replacement]) =>
      replacement === "$URL" ? text.replace(pattern, (url) => redactUrl(url)) : text.replace(pattern, replacement),
    value.slice(0, 4000),
  );
}
