import { PublicInformation, publicOperator } from "../../components/public-information";
import { linkClass } from "../../components/form-feedback";

export default function ContactPage() {
  const { name, address, email } = publicOperator();
  return <PublicInformation title="Contact">
    {name && <p>{name}</p>}
    {address && <address className="whitespace-pre-line not-italic">{address}</address>}
    {email ? <p>For support or privacy questions, email <a className={linkClass} href={`mailto:${email}`}>{email}</a>.</p>
      : <p>A public contact email is currently unavailable.</p>}
  </PublicInformation>;
}
