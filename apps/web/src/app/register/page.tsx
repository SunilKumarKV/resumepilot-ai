import { AccountLayout } from "../../components/account-layout";
import { CredentialsForm } from "../../components/credentials-form";

export default function RegisterPage() {
  return (
    <AccountLayout title="Create your account">
      <CredentialsForm mode="register" />
    </AccountLayout>
  );
}
