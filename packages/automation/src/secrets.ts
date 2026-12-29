// Secret values live in memory only. Everything written to disk passes through mask().
import { LagballError } from "@lagball/contracts";

export type Secrets = ReadonlyMap<string, string>;

export function secretValue(secrets: Secrets, name: string): string {
  const value = secrets.get(name);
  if (value === undefined) throw new LagballError("invalid_input", `Secret ${name} is not set`);
  return value;
}

/** Replaces every secret value, also in its URL-encoded, form-encoded and JSON-escaped spelling. */
export function maskSecrets(text: string, secrets: Secrets): string {
  let out = text;
  for (const [name, value] of secrets) {
    const encoded = encodeURIComponent(value);
    const spellings = new Set([value, encoded, encoded.replaceAll("%20", "+"), JSON.stringify(value).slice(1, -1)]);
    for (const spelling of [...spellings].sort((a, b) => b.length - a.length)) {
      out = out.replaceAll(spelling, `[secret ${name}]`);
    }
  }
  return out;
}

/** Masks every string inside plain JSON data. Numbers stay intact, unlike masking the serialized text. */
export function maskJson<T>(value: T, secrets: Secrets): T {
  if (!secrets.size) return value;
  return JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === "string" ? maskSecrets(v, secrets) : v)));
}
