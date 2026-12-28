import { publicMetadata } from "../../../site-config";
import Link from "next/link";
import { PublicInformation, publicOperator } from "../../components/public-information";
import { linkClass } from "../../components/form-feedback";

export const metadata = publicMetadata("/terms", "Terms", "Read about ResumePilot AI guidance and how it presents third-party job listings.");

export default function TermsPage() {
  const { name } = publicOperator();
  return <PublicInformation title="Terms">
    {name && <p>ResumePilot AI is operated by {name}.</p>}
    <p>ResumePilot helps you assess a resume, compare it with a job description and organize applications. Scores and generated suggestions are guidance. Review them before relying on them or sending an application.</p>
    <p>Third-party listings can include a short excerpt, source attribution and a link to the original posting. Use the original posting to confirm availability and application instructions. Closed listings leave discovery. Cleanup applies the configured retention period to closed provider listings without saved references. Saved application history retains available references.</p>
    <p>Upload or submit material you have permission to use. For information about stored data and account controls, see <Link className={linkClass} href="/privacy">Privacy</Link>.</p>
    <p>For questions about the service, use the <Link className={linkClass} href="/contact">contact page</Link>.</p>
  </PublicInformation>;
}
