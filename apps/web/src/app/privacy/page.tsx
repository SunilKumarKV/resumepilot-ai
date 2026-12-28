import { publicMetadata } from "../../../site-config";
import Link from "next/link";
import { PublicInformation, publicOperator } from "../../components/public-information";
import { linkClass } from "../../components/form-feedback";

export const metadata = publicMetadata("/privacy", "Privacy", "Learn what ResumePilot AI stores and how to manage your account data.");

export default function PrivacyPage() {
  const { name } = publicOperator();
  return <PublicInformation title="Privacy">
    {name && <p>ResumePilot AI is operated by {name}.</p>}
    <p>ResumePilot stores account information, extracted resume text, saved analyses, job links, saved job descriptions and application history. The session cookie identifies your signed-in session. The server stores a digest of the session token.</p>
    <p>When you request an AI action, Gemini receives the material needed for that action, such as bounded resume text, reviewed facts or relevant job requirements. Resume analysis filters common contact details before sending text. The request uses extracted material instead of the original upload and excludes account credentials and session tokens. Read the <Link className={linkClass} href="/data-privacy">AI inputs and resume data guide</Link> for the details of each action.</p>
    <p>Open <Link className={linkClass} href="/settings#account-data">account settings</Link> to export your data or delete your account. You can also remove individual resumes and saved items in their workspaces.</p>
    <p>For a privacy question, use the <Link className={linkClass} href="/contact">contact page</Link>.</p>
  </PublicInformation>;
}
