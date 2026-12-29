import type { Metadata } from "next";
import Link from "next/link";
import { AccessNotice } from "@/components/access-notice";
import { AppShot } from "@/components/app-shot";
import { JsonLd } from "@/components/json-ld";
import { BudgetGate } from "@/components/landing/budget-gate";
import { CompareRuns } from "@/components/landing/compare-runs";
import { CallToAction, Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Instruments } from "@/components/landing/instruments";
import { Motion } from "@/components/landing/motion";
import { Section } from "@/components/landing/section";
import { Waterfall } from "@/components/landing/waterfall";
import { site } from "@/config/site";
import { COMPARISON, COMPARISON_ROWS } from "@/content/comparison";
import { FAQ } from "@/content/faq";
import { pageMetadata } from "@/lib/page-metadata";
import { getDistribution, type Repository } from "@/lib/releases";

export const revalidate = 3600;
export const metadata = {
  ...pageMetadata(site.title, site.description, "/"),
  title: { absolute: site.title },
} satisfies Metadata;

/** A finding of the application, word for word, with what each part is for. */
const FINDING = [
  ["What was observed", "1 request(s) failed"],
  ["How it is known", "Measured in this session, confidence high, rule failed-requests v1"],
  ["What to change", "Fix or remove the requests that fail."],
  ["How to test it", "Record again and filter the network table by failed status."],
] as const;

const PROMPT = [
  ["Issue", "What was found, in one line."],
  ["Severity", "Critical to Low, with the reason."],
  ["Impact", "What it means for a visitor."],
  ["Evidence", "Measured values, requests and messages."],
  ["Location", "File and line or element, only if recorded."],
  ["Fix", "What to change."],
  ["Verification", "How to record again and check."],
] as const;

const JOURNEY = [
  ["Go to a path", "/"],
  ["Start a named measure", "open cart"],
  ["Click", "role=button :: Cart"],
  ["Check that an element is visible", "testid=cart"],
  ["Stop a named measure", "open cart"],
] as const;

const LAYERS = [
  ["Interface", "Sandboxed. It cannot reach your files or the network."],
  ["Main process", "Checks every command before it passes it on."],
  ["Engine", "A separate process that records and analyzes."],
  ["Google Chrome", "Your installed version, with its sandbox on, in a profile of its own."],
  ["Your disk", "A SQLite database and files, in a folder you can choose."],
] as const;

const COMMUNITY = [
  ["Report a problem", site.links.newIssue, "With the steps and your versions."],
  ["Suggest a feature", site.links.newIssue, "Describe the problem it would solve."],
  ["Change the code", "/contributing", "How to set up, test and open a pull request."],
  ["Read the source", site.links.github, "The application, its tests and its known limits."],
  ["Release history", "/changelog", "Every version, with its notes."],
  ["License", "/license", "Apache-2.0."],
] as const;

function RepositoryFacts({ repository }: { repository: Repository }) {
  return (
    <dl className="mt-10 flex flex-wrap gap-x-12 gap-y-4">
      {[
        ["Stars", repository.stars],
        ["Forks", repository.forks],
        ["Open issues and pull requests", repository.openIssues],
      ].map(([name, value]) => (
        <div key={name}>
          <dt className="text-sm text-muted-foreground">{name}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function HomePage() {
  const { latest, isPublic, repository } = await getDistribution();
  return (
    <Motion>
      <Hero latest={latest} />

      <Section id="overview" title="A slow page has a reason. Lagball is built to find it.">
        <div className="mt-10 grid gap-x-16 gap-y-8 text-lg leading-relaxed md:grid-cols-2">
          <p>
            Lagball is a desktop application for developers who own the speed of a website. It opens a page in Google
            Chrome, records what the browser does, and keeps the recording on your computer.
          </p>
          <p>
            Scores tell you that something is slow. Lagball connects the number to the request, the function or the
            element behind it, and repeats the measurement until you know whether your change helped.
          </p>
          <p>
            It does not replace the developer tools of your browser. Use those to look into the page in front of you.
            Use Lagball when you need the answer to last: saved sessions, equal conditions, several runs, and a report.
          </p>
          <p>
            It measures on one computer, in one browser. It has no data from real visitors, and says so in every report.
          </p>
        </div>
      </Section>

      <Section
        id="findings"
        title="Findings that show their evidence"
        intro="Every finding comes from a fixed rule over recorded data. This one is from a recording of our test page."
        className="border-t bg-card"
      >
        <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <dl className="border-t">
            {FINDING.map(([part, text]) => (
              <div key={part} className="border-b py-4">
                <dt className="text-sm text-muted-foreground">{part}</dt>
                <dd className="mt-1 text-lg">{text}</dd>
              </div>
            ))}
          </dl>
          <AppShot
            name="findings"
            alt="The finding in Lagball, with its evidence"
            sizes="(min-width: 64rem) 44rem, 100vw"
          />
        </div>
      </Section>

      <Section
        id="fix"
        title="Hand the problem to your coding assistant"
        intro="Lagball writes a prompt for each problem it found, from what it recorded. Paste it into Claude, ChatGPT, Codex or any other assistant. No API key, and Lagball sends nothing."
        className="border-t"
      >
        <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <AppShot
            name="fix-with-ai"
            alt="The Fix with AI dialog: the problems of a recording by severity, and the prompt for the selected one"
            sizes="(min-width: 64rem) 44rem, 100vw"
          />
          <div>
            <h3 className="text-lg font-semibold">What a prompt holds</h3>
            <dl className="mt-3 border-t">
              {PROMPT.map(([part, text]) => (
                <div key={part} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-4 border-b py-2.5">
                  <dt>{part}</dt>
                  <dd className="text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 text-muted-foreground">
              The prompt holds addresses and code of your page, so read it before you share it.{" "}
              <Link href="/docs/fix-with-ai" className="link text-foreground">
                How Fix with AI works
              </Link>
            </p>
          </div>
        </div>
      </Section>

      <Section
        id="waterfall"
        title="See what the page waited for"
        intro="A recording of our test page, which has problems on purpose. Select a request. The times are in milliseconds."
      >
        <Waterfall />
      </Section>

      <Section
        id="instruments"
        title="Eight views of the same moment"
        intro="Select something in one view, and the others show it too."
        className="border-t"
      >
        <Instruments />
      </Section>

      <Section
        id="compare"
        title="Did it help? Ask more than one run."
        intro="Lagball alternates both sides, compares the medians, and says why it is sure. This experiment blocked one script of our test page. It made the page faster, and broke a request."
        className="border-t bg-card"
      >
        <CompareRuns />
      </Section>

      <Section id="verify" title="Keep it fast" className="border-t">
        <div className="mt-12 grid gap-16 lg:grid-cols-2 lg:gap-20">
          <div>
            <h3 className="text-2xl font-semibold">Budgets stop a regression</h3>
            <p className="mt-3 mb-8 leading-relaxed text-muted-foreground">
              Set a limit. The command line checks it on every build and answers with an exit code. Try it with the
              experiment above.
            </p>
            <BudgetGate />
          </div>
          <div>
            <h3 className="text-2xl font-semibold">Journeys repeat what people do</h3>
            <p className="mt-3 mb-8 leading-relaxed text-muted-foreground">
              Record your clicks once, or write the steps. A journey runs the same way each time and can time a part of
              itself.
            </p>
            <ol className="border-t">
              {JOURNEY.map(([step, value], index) => (
                <li key={`${step}${value}`} className="flex flex-wrap items-baseline gap-x-4 border-b py-3">
                  <span className="w-4 text-muted-foreground tabular-nums">{index + 1}</span>
                  <span>{step}</span>
                  <code className="ml-auto font-mono text-sm text-muted-foreground">{value}</code>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <p className="mt-16 max-w-3xl text-lg leading-relaxed">
          Then hand it over: as HTML, PDF, JSON, CSV or HAR, or as an archive that a colleague opens in their own
          Lagball.{" "}
          <Link href="/features#verify" className="link">
            See all features
          </Link>
        </p>
      </Section>

      <Section id="how" title="From a slow page to a proven fix" className="border-t">
        <HowItWorks />
      </Section>

      <Section
        id="why"
        title="Where Lagball fits"
        intro="These tools are good at different things, and you may well use more than one."
        className="border-t bg-card"
      >
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable area has to be reachable with the keyboard */}
        <section aria-label="Comparison of tools" tabIndex={0} className="mt-12 overflow-x-auto">
          <table className="w-full min-w-[60rem] table-fixed text-left">
            <thead>
              <tr>
                <td className="w-36 border-b" />
                {COMPARISON.map((tool) => (
                  <th
                    key={tool.name}
                    scope="col"
                    className={`border-b px-4 pb-3 text-lg font-semibold ${tool.source ? "" : "border-t-2 border-t-primary bg-background pt-3"}`}
                  >
                    {tool.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row, index) => (
                <tr key={row}>
                  <th scope="row" className="border-b py-4 pr-4 align-top font-normal text-muted-foreground">
                    {row}
                  </th>
                  {COMPARISON.map((tool) => (
                    <td
                      key={tool.name}
                      className={`border-b px-4 py-4 align-top leading-relaxed ${tool.source ? "" : "bg-background"}`}
                    >
                      {tool.cells[index]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="mt-5 text-sm text-muted-foreground">
          Based on their own documentation, read on December 29, 2026:{" "}
          {COMPARISON.flatMap((tool) => (tool.source ? [tool.source] : [])).map((source, index) => (
            <span key={source.href}>
              {index > 0 && ", "}
              <a className="link" href={source.href}>
                {source.label}
              </a>
            </span>
          ))}
          . The last row is our own judgment.
        </p>
      </Section>

      <Section id="privacy" title="Your recordings stay with you" className="border-t">
        <div className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-20">
          <div className="space-y-5 text-lg leading-relaxed">
            <p>No account, no telemetry, no upload. Lagball writes to a folder on your disk and reads from it.</p>
            <p>
              Cookies, authorization headers and bodies of a recording are never stored. Known tokens and email
              addresses are replaced before anything is saved.
            </p>
            <p className="text-muted-foreground">
              Raw traces, heap snapshots and screenshots can still contain what the page contained. They leave Lagball
              only if you export them, and heap snapshots never do.{" "}
              <Link href="/docs/security-and-privacy" className="link text-foreground">
                What is stored, and what is not
              </Link>
            </p>
          </div>
          <div>
            <h3 className="sr-only">Layers of the application</h3>
            <ol>
              {LAYERS.map(([name, text], index) => (
                <li
                  key={name}
                  className="border-l-2 border-l-primary py-3 pl-5"
                  style={{ marginLeft: `${index * 1.25}rem` }}
                >
                  <span className="font-semibold">{name}</span>
                  <span className="block text-muted-foreground">{text}</span>
                </li>
              ))}
            </ol>
            <p className="mt-6">
              <Link href="/docs/architecture" className="link">
                Read about the architecture
              </Link>
            </p>
          </div>
        </div>
      </Section>

      <Section
        id="community"
        title="Open source, on GitHub"
        intro="The source code is licensed under Apache-2.0."
        className="border-t bg-card"
      >
        {!isPublic && (
          <div className="mt-8 max-w-3xl">
            <AccessNotice />
          </div>
        )}
        {repository && <RepositoryFacts repository={repository} />}
        <ul className="mt-10 grid gap-x-12 border-t md:grid-cols-2">
          {COMMUNITY.map(([label, href, text]) => (
            <li key={label} className="border-b py-4">
              <Link href={href} className="link font-medium">
                {label}
              </Link>
              <span className="block text-muted-foreground">{text}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="faq" title="Questions" className="border-t">
        <div className="mt-10 max-w-4xl border-t">
          {FAQ.map(({ question, answer, link }) => (
            <details key={question} name="faq" className="group border-b">
              <summary className="flex items-center justify-between gap-6 py-5 text-lg font-medium [&::-webkit-details-marker]:hidden">
                {question}
                <span
                  aria-hidden="true"
                  className="text-2xl font-light text-muted-foreground transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="max-w-2xl pb-6 leading-relaxed text-muted-foreground">
                {answer}{" "}
                <Link href={link.href} className="link text-foreground">
                  {link.label}
                </Link>
              </p>
            </details>
          ))}
        </div>
      </Section>

      <section aria-labelledby="start-title" className="border-t">
        <div className="ruler" aria-hidden="true" />
        <div className="shell py-24 md:py-32">
          <h2 id="start-title" className="display max-w-4xl text-5xl md:text-7xl">
            Record your first page.
          </h2>
          <div className="mt-10">
            <CallToAction latest={latest} />
          </div>
        </div>
      </section>

      <JsonLd
        data={{
          "@type": "SoftwareApplication",
          name: site.name,
          description: site.description,
          url: site.url,
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Windows, macOS, Ubuntu",
          license: "https://www.apache.org/licenses/LICENSE-2.0",
          offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
          ...(latest && { softwareVersion: latest.version }),
        }}
      />
      <JsonLd
        data={{
          "@type": "FAQPage",
          mainEntity: FAQ.map(({ question, answer }) => ({
            "@type": "Question",
            name: question,
            acceptedAnswer: { "@type": "Answer", text: answer },
          })),
        }}
      />
    </Motion>
  );
}
