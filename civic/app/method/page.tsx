import type { Metadata } from "next";
import Link from "next/link";

import { StatusLegend } from "@/components/status-legend";
import { REVIEWS_REQUIRED } from "@/lib/rules/review";
import { VERIFICATION_MAX_AGE_DAYS } from "@/lib/rules/deadlines";

export const metadata: Metadata = { title: "How this works" };

export default function MethodPage() {
  return (
    <article className="max-w-3xl space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">How this works, and what it can&rsquo;t do</h1>
        <p className="mt-2 text-muted">
          The chain this prototype is built around: public information → traceable evidence → what
          it means → who decides → what people can do → what happened.
        </p>
      </header>

      <Section title="Following the money">
        <ul className="list-disc pl-5">
          <li>Records come from government open data. Private people are dropped while the files are read, before anything is stored.</li>
          <li>Two small models are trained on this computer: one tells organisations from people, the other joins different spellings of one organisation. <Link href="/data">How well they do</Link></li>
          <li>Questions come from seven fixed tests, each shown in full with the ordinary reasons beside it. No model decides what is a question, and nothing is scored or ranked by how bad it looks.</li>
          <li><Link href="/charities">Charities</Link> are shown in their own words: what each told the tax agency it took in, from which governments, and who it passed money to. Those figures overlap with the province&rsquo;s grants, so they are never added together.</li>
          <li>Small businesses named after a person, and one professional&rsquo;s own corporation, aren&rsquo;t named in a question. A larger firm is, even when it carries its owner&rsquo;s name.</li>
        </ul>
        <p>
          Everything below was worked out on an invented case first: <Link href="/issues">see the worked example</Link>.
        </p>
      </Section>

      <Section title="Who held office" id="offices">
        <ul className="list-disc pl-5">
          <li><Link href="/offices">Look up a first and last name</Link>, or find the minister who answered for a department on a day. The names come from the Assembly, the province and, for MPs and councils, Represent, where a non-profit copies them from official sites. The page says who it leaves out.</li>
          <li>It holds public offices only: no donors, grant recipients, lobbyists or ordinary staff.</li>
          <li>Holding an office is ordinary. Two people can share a name, so entries from different lists are never joined. A person&rsquo;s name is never put beside a question.</li>
        </ul>
      </Section>

      <Section title="Tools for Claude" id="claude">
        <p>
          The same records can be read by Claude, through two small programs that run on your computer. One reads what&rsquo;s here and never goes online. The other can ask six sites about organisations already in the records: Canada&rsquo;s open data site, a worldwide register of companies, the Internet Archive, Alberta&rsquo;s news releases, a collection of court decisions and the journalists&rsquo; offshore leaks database. None of its tools takes a person&rsquo;s name, and it refuses a firm whose name looks like a person&rsquo;s first and last name. That test can miss one, and a firm with only a surname is looked up. If you ask about an old web page, its address is sent as you gave it. What you ask Claude, and what the tools answer, goes to Claude. How to turn them on is in <code>mcp/README.md</code>.
        </p>
      </Section>

      <Section title="Photos and videos">
        <ul className="list-disc pl-5">
          <li><Link href="/evidence">The files you add</Link> stay in your browser. This tool has nowhere to upload them to.</li>
          <li>What a file says about itself is shown apart from what you were told, and neither is called proof. No line here says a picture is real or fake.</li>
          <li>If the time zone is right, the sun check can rule out a time and place. It can&rsquo;t prove one.</li>
          <li>There is no face search, and nothing that finds where a person lives or is.</li>
        </ul>
      </Section>

      <StatusLegend />

      <Section title="Claims are tested one proposition at a time">
        <p>
          A claim is reworded until evidence can bear on it, and a broad claim (&ldquo;the plant is
          safe&rdquo;) is split into the separate propositions it bundles. Each has its own status.
          Institutions&rsquo; statements and allegations against institutions go through the same
          process; neither is taken as true because of who said it.
        </p>
        <ul className="list-disc pl-5">
          <li>
            Repetition isn&rsquo;t corroboration: a repost or a news story retelling a record points
            back to its origin, and only origins are counted.
          </li>
          <li>
            A hazard in an animal study isn&rsquo;t a demonstrated risk at a given exposure, and
            approval isn&rsquo;t proof of safety.
          </li>
          <li>
            A patent shows a claimed idea, not that it works or is in use. Funding is a
            relationship, not proof of control.
          </li>
          <li>
            Evidence about the past, or about one activity, is kept apart from claims about the
            present or about others.
          </li>
          <li>&ldquo;Insufficient evidence&rdquo; never means false.</li>
        </ul>
      </Section>

      <Section title="Five kinds of content, always labelled">
        <p>
          What a source says (quoted, never retyped: every quotation is the source record&rsquo;s
          own text, linked to where it sits), what the evidence supports, our interpretation, what
          remains unknown, and what action is justified. Review status is shown on every claim.
        </p>
      </Section>

      <Section title="Review">
        <ul className="list-disc pl-5">
          <li>
            High-stakes claims (health, a public office-holder&rsquo;s conduct, anything an action
            rests on) need {REVIEWS_REQUIRED.highStakes} reviews; others need{" "}
            {REVIEWS_REQUIRED.other}.
          </li>
          <li>
            A claim that rests on a value estimated by eye from a chart can&rsquo;t be marked
            reviewed without a reviewer with scientific expertise.
          </li>
          <li>
            A status that a claim&rsquo;s linked evidence doesn&rsquo;t back up is shown as
            unresolved, whatever was recorded.
          </li>
          <li>
            Corrections are logged on the claim with the reason. Disagreements are logged, not
            deleted.
          </li>
        </ul>
      </Section>

      <Section title="Deadlines and legal text">
        <ul className="list-disc pl-5">
          <li>
            A deadline counts as current only if it is still ahead and was checked against its
            source in the last {VERIFICATION_MAX_AGE_DAYS} days. Otherwise it says &ldquo;check this
            date&rdquo; or &ldquo;closed&rdquo;.
          </li>
          <li>
            Proposed text is labelled &ldquo;would bind if passed: not in force&rdquo;. It
            can&rsquo;t be shown as binding, and a guideline can&rsquo;t be shown as more than
            guidance.
          </li>
          <li>
            Original wording sits beside every plain-language explanation, with a flag where a
            lawyer&rsquo;s reading is needed. None of it is legal advice.
          </li>
        </ul>
      </Section>

      <Section title="What it never does">
        <ul className="list-disc pl-5">
          <li>
            Send, file, submit, publish, join or contact anything or anyone. It drafts; you approve
            this exact text; you send it yourself.
          </li>
          <li>Name private individuals on purpose. The only people named are those who hold or held a public office. A firm can carry its owner&rsquo;s name, and <Link href="/data">a name can slip through</Link>.</li>
          <li>
            Rank people, or tell anyone what to think. Where there is no verified way to act, it
            says so.
          </li>
        </ul>
      </Section>

      <Section title="Privacy in this prototype">
        <ul className="list-disc pl-5">
          <li>No accounts, no analytics, no cookies. The server holds no data about you.</li>
          <li>
            Your riding, opinions, letters, case notes, drafts and coalition notes are kept in this
            browser&rsquo;s storage only, under keys starting <code>civic-trace:</code>. The button
            at the foot of every page clears them.
          </li>
          <li>
            The browser is told to block connections and form posts to any other site, and the
            server answers only on this computer.
          </li>
        </ul>
      </Section>

      <Section title="Limits">
        <ul className="list-disc pl-5">
          <li>
            Public records can&rsquo;t reveal what was never disclosed. Not being able to see
            something isn&rsquo;t evidence of wrongdoing.
          </li>
          <li>
            Nothing here certifies scientific or legal truth, and nothing here replaces qualified
            scientific or legal review.
          </li>
          <li>
            No language model runs in this app. The worked example&rsquo;s assessments were written by
            hand; the money pages use the two small models described above, and fixed rules.
          </li>
        </ul>
      </Section>

      <Section title="What is invented in the worked example">
        <ul className="list-disc pl-5">
          <li>
            All content: the town, the province, the bodies, the company, the substance MX-7, the
            documents, the quotations, the figures, the dates.
          </li>
          <li>
            The reviewers (&ldquo;Reviewer 1&rdquo; and so on), the archive (hashes are real, of the
            demo text), the coalition and its members.
          </li>
          <li>The dispute button. Source ingestion: sources are typed in by hand.</li>
        </ul>
        <p>
          The read-only <Link href="/api/v0">API</Link> serves the same demo data, labelled the same
          way.
        </p>
      </Section>
    </article>
  );
}

function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="space-y-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}
