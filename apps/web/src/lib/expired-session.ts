import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { expiredLogin } from "./session-feedback";

export async function redirectExpiredSession(): Promise<never> {
  redirect(expiredLogin((await headers()).get("x-resumepilot-return-path")));
}
