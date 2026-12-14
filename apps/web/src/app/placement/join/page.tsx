"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AccountLayout } from "../../../components/account-layout";
import { buttonClass, linkClass, readError } from "../../../components/form-feedback";

export default function JoinPlacementPage() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function join() {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (!token) {
      setError("This invitation link is incomplete. Ask your placement cell for a new link.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/placement/join", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
      });
      if (response.status === 401) setError("Sign in with the invited email in another tab, then return here and try again.");
      else if (!response.ok) setError((await readError(response)).message);
      else {
        window.history.replaceState(null, "", "/placement/join");
        router.replace("/placement");
      }
    } catch {
      setError("You could not join the placement cell. Check the connection and retry.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AccountLayout title="Join a placement cell" publicPage>
      <p className="mb-4">Use the account with the email your coordinator invited. Keep this tab open while you sign in.</p>
      <Link className={linkClass} href="/login" target="_blank" rel="noreferrer">Sign in in a new tab</Link>
      <div className="mt-4">
        <button type="button" className={buttonClass} disabled={pending} onClick={() => void join()}>
          {pending ? "Joining…" : "Join placement cell"}
        </button>
        {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
      </div>
    </AccountLayout>
  );
}
