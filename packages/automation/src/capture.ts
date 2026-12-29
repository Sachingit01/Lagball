// Turns clicks and typing in a visible browser into draft steps. Sensitive values are never sent to Lagball.
import { randomUUIDv7 } from "node:crypto";
import { Locator, Step } from "@lagball/contracts";
import type { BrowserContext, Frame } from "playwright";
import { z } from "zod";

// Runs in every frame. Only trusted events count, so page scripts cannot add steps by dispatching events.
const listener = `;(() => {
  const emit = window.__lagballStep;
  if (!emit) return;
  const SENSITIVE = /pass|secret|token|otp|pin|cvv|cvc|card|iban|ssn|email|phone|user/i;
  const text = (v) => (v || "").replace(/\\s+/g, " ").trim().slice(0, 200);
  const roleOf = (el) => el.getAttribute("role") || ({ A: el.hasAttribute("href") ? "link" : "", BUTTON: "button", SUMMARY: "", SELECT: "combobox", TEXTAREA: "textbox" })[el.nodeName]
    || (el.nodeName === "INPUT" ? ({ button: "button", submit: "button", reset: "button", checkbox: "checkbox", radio: "radio", search: "searchbox", range: "slider" })[el.type] || "textbox" : "");
  const labelOf = (el) => text(el.getAttribute("aria-label") || (el.labels && el.labels[0] && el.labels[0].textContent));
  const cssOf = (el) => {
    if (el.id) return "#" + CSS.escape(el.id);
    const parts = [];
    for (let at = el; at && at.nodeType === 1 && parts.length < 8; at = at.parentElement) {
      if (at.id) { parts.unshift("#" + CSS.escape(at.id)); break; }
      const same = at.parentElement ? [...at.parentElement.children].filter((c) => c.nodeName === at.nodeName) : [at];
      parts.unshift(at.nodeName.toLowerCase() + (same.length > 1 ? ":nth-of-type(" + (same.indexOf(at) + 1) + ")" : ""));
    }
    return parts.join(" > ");
  };
  const isField = (el) => el.matches("input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=image]), textarea, select");
  const locate = (el) => {
    const out = [];
    const testid = el.getAttribute("data-testid");
    if (testid) out.push({ by: "testid", value: testid.slice(0, 500) });
    const label = labelOf(el), role = roleOf(el);
    const name = label || (isField(el) ? "" : text(el.textContent || el.value));
    if (role && name) out.push({ by: "role", value: role, name });
    if (label && isField(el)) out.push({ by: "label", value: label });
    if (el.placeholder) out.push({ by: "placeholder", value: text(el.placeholder) });
    out.push({ by: "css", value: cssOf(el).slice(0, 500) });
    return out;
  };
  const dirty = new Set();
  const fill = (el) => {
    if (!dirty.delete(el)) return;
    const hints = [el.name, el.id, el.type, el.autocomplete, labelOf(el), el.placeholder].join(" ");
    const sensitive = ["password", "email", "tel"].includes(el.type) || SENSITIVE.test(hints);
    emit({ action: "fill", locators: locate(el), hint: labelOf(el) || el.name || el.id || "VALUE", ...(sensitive ? {} : { value: el.value.slice(0, 2000) }) });
  };
  addEventListener("input", (e) => { const el = e.composedPath()[0]; if (e.isTrusted && el instanceof Element && isField(el)) dirty.add(el); }, true);
  addEventListener("change", (e) => { const el = e.composedPath()[0]; if (e.isTrusted && el instanceof Element && isField(el)) { dirty.add(el); fill(el); } }, true);
  addEventListener("keydown", (e) => {
    const el = e.composedPath()[0];
    if (!e.isTrusted || e.key !== "Enter" || !(el instanceof Element) || !el.matches("input")) return;
    fill(el);
    emit({ action: "press", key: "Enter" });
  }, true);
  addEventListener("click", (e) => {
    const from = e.composedPath()[0];
    // detail is 0 for the click a browser synthesizes when Enter submits a form.
    if (!e.isTrusted || !(from instanceof Element) || (e.detail === 0 && from.matches("[type=submit], button"))) return;
    if (from.nodeName === "CANVAS") return emit({ action: "note", note: "A click on a canvas cannot be replayed by element" });
    const el = from.closest("a, button, [role], input, summary, label, [data-testid]") || from;
    for (const field of [...dirty]) fill(field);
    if (!isField(el)) emit({ action: "click", locators: locate(el) });
  }, true);
})();`;

const Captured = z.discriminatedUnion("action", [
  z.object({ action: z.literal("click"), locators: z.array(Locator).min(1).max(6) }),
  z.object({
    action: z.literal("fill"),
    locators: z.array(Locator).min(1).max(6),
    hint: z.string().max(300),
    value: z.string().max(2000).optional(),
  }),
  z.object({ action: z.literal("press"), key: z.literal("Enter") }),
  z.object({ action: z.literal("note"), note: z.string().max(300) }),
]);

const secretName = (hint: string) =>
  hint
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^[^A-Z]+|_+$/g, "")
    .slice(0, 40) || "VALUE";

async function frameSelector(frame: Frame): Promise<string | undefined> {
  if (!frame.parentFrame()) return undefined;
  const element = await frame.frameElement();
  return element.evaluate((node) => {
    const el = node as Element;
    const id = el.getAttribute("id");
    const name = el.getAttribute("name");
    const src = el.getAttribute("src");
    if (id) return `#${CSS.escape(id)}`;
    if (name) return `iframe[name=${JSON.stringify(name)}]`;
    return src ? `iframe[src=${JSON.stringify(src)}]` : "iframe";
  });
}

export async function captureJourney(context: BrowserContext, startPath: string) {
  const base = () => ({ id: randomUUIDv7(), timeoutMs: 10_000 });
  const steps: Step[] = [Step.parse({ ...base(), action: "navigate", path: startPath })];
  const notes = new Set<string>();
  let queue: Promise<void> = Promise.resolve();

  async function add(raw: unknown, frame: Frame): Promise<void> {
    const parsed = Captured.safeParse(raw);
    if (!parsed.success || steps.length >= 200) {
      notes.add(
        parsed.success ? "Only the first 200 steps were kept" : "An action could not be described and was skipped",
      );
      return;
    }
    const event = parsed.data;
    if (event.action === "note") return void notes.add(event.note);
    if (event.action === "press") return void steps.push(Step.parse({ ...base(), ...event }));
    const selector = await frameSelector(frame);
    const place = { locators: event.locators, ...(selector ? { frame: selector } : {}) };
    if (event.action === "click") return void steps.push(Step.parse({ ...base(), ...place, action: "click" }));
    const last = steps.at(-1);
    // Typing again into the same field replaces the earlier step.
    if (last?.action === "fill" && JSON.stringify(last.locators) === JSON.stringify(event.locators)) steps.pop();
    const input = event.value === undefined ? { secret: secretName(event.hint) } : { value: event.value };
    if (event.value === undefined) {
      notes.add(`A sensitive value was not recorded. Set the secret ${secretName(event.hint)} before replaying.`);
    }
    steps.push(Step.parse({ ...base(), ...place, ...input, action: "fill" }));
  }

  await context.exposeBinding("__lagballStep", ({ frame }, raw: unknown) => {
    queue = queue
      .then(() => add(raw, frame))
      .catch(() => void notes.add("An action was lost because its frame closed"));
  });
  await context.addInitScript({ content: listener });
  context.on("page", () => notes.add("A new page opened. Add a switch-page step where the journey continues in it."));
  return {
    async finish(): Promise<{ steps: Step[]; notes: string[] }> {
      await queue;
      return { steps, notes: [...notes] };
    },
  };
}
