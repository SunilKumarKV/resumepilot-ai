import { LoadingCrossfade } from "../../components/loading-crossfade";
import { Reveal } from "../../components/reveal";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Resume data and privacy", robots: { index: false, follow: false } };

export default function DataPrivacyPage() {
  return <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
    <Link href="/" className="font-semibold text-link underline">ResumePilot AI</Link>
    <h1 className="text-2xl font-semibold">Resume data and privacy</h1>
    <LoadingCrossfade title="Resume data and privacy" className="space-y-5">
      <p className="text-sm text-ink-muted">Policy version 2026-12-17.1</p>
      <Reveal className="space-y-2">
        <h2 className="text-lg font-semibold">What ResumePilot stores</h2>
        <p>Uploaded files are scanned when a scanner is configured and parsed in memory. ResumePilot keeps file metadata, extracted text, reviewed fields, builder drafts and saved versions. The original PDF or DOCX bytes are released after processing.</p>
        <p>Saved comparisons can include evidence from the resume. Archiving hides a resume from active lists and retains the data. Deleting a resume removes its versions, analyses and share links, and clears linked resume references from application history.</p>
      </Reveal>
      <Reveal className="space-y-2">
        <h2 className="text-lg font-semibold">What AI actions send</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Resume analysis sends up to 20,000 characters after filtering common contact details. Other personal details may remain. If you explicitly allow a fallback, the same filtered text may be sent to one other Gemini model after a transient failure or timeout. Fallback disclosure version 2026-12-19.1.</li>
          <li>Editorial feedback sends selected excerpts. Project Coach sends the project facts you enter.</li>
          <li>Tailoring and cover letters send selected reviewed facts or excerpts and relevant job requirements.</li>
          <li>Interview practice sends the job title, company, skill requirements and up to 600 characters of the stored job description. It also sends selected projects and bounded reviewed skills, work and internship facts. Common email addresses and phone numbers are filtered before the prompt is built.</li>
          <li>Learning priorities from saved jobs send only unmatched skill names. Counts and links are calculated in ResumePilot.</li>
          <li>Job analysis sends the job description text you approve.</li>
        </ul>
        <p>Hybrid job search uses the search terms you submit. Role exploration uses your question to find eligible listings and sends selected listing topics to Gemini for guidance.
          If you request semantic relevance, the embedding provider receives only relevant reviewed skill names.
          The job index stores listing embeddings. Resume vectors and private job descriptions stay outside it.</p>
        <p>Gemini receives these inputs when configured. Test mode works locally. Each approved AI action records its purpose, provider, policy version and time, with no input text in that record. Queued resume analysis also stores model, prompt version, timings, outcomes and available token counts. These operational records do not contain prompts, resume text or provider responses.</p>
      </Reveal>
      <Reveal className="space-y-2">
        <h2 className="text-lg font-semibold">Links and retention</h2>
        <p>A share link opens one saved version until expiry or revocation. Enabled downloads can be kept by recipients. Deleting the version or account ends access. Application data has no automatic expiry in the current service. Hosting backups follow the deployment operator’s settings and may retain older copies.</p>
      </Reveal>
    </LoadingCrossfade>
  </main>;
}
