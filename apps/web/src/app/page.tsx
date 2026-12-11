import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl items-center px-6 py-16 sm:px-12">
      <div className="border-t-4 border-teal-700 pt-8">
        <h1 className="text-5xl font-semibold tracking-tight sm:text-7xl">ResumePilot AI</h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-700 sm:text-xl">
          AI resume analysis and explainable job matching for students and freshers.
          Understand how your resume fits a job description and decide what to improve.
        </p>
        <nav aria-label="Candidate account" className="mt-8 flex flex-wrap items-center gap-5">
          <Link href="/register" className="rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white hover:bg-teal-900">Create an account</Link>
          <Link href="/login" className="font-semibold text-teal-800 underline underline-offset-4">Sign in</Link>
          <Link href="/profile" className="font-semibold text-teal-800 underline underline-offset-4">Career profile</Link>
          <Link href="/resumes" className="font-semibold text-teal-800 underline underline-offset-4">Resumes</Link>
          <Link href="/jobs" className="font-semibold text-teal-800 underline underline-offset-4">Jobs</Link>
          <Link href="/compare" className="font-semibold text-teal-800 underline underline-offset-4">Compare</Link>
          <Link href="/dashboard" className="font-semibold text-teal-800 underline underline-offset-4">Dashboard</Link>
          <Link href="/recommendations" className="font-semibold text-teal-800 underline underline-offset-4">Recommendations</Link>
        </nav>
      </div>
    </main>
  );
}
