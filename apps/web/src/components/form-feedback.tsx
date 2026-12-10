export const inputClass = "mt-1 w-full rounded-lg border border-stone-400 bg-white px-3 py-2 text-slate-950 focus:outline-2 focus:outline-teal-700";
export const buttonClass = "rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white hover:bg-teal-900 disabled:opacity-60";
export const linkClass = "font-semibold text-teal-800 underline underline-offset-4";

export type FormError = { message: string; fields?: Record<string, string> };

export async function readError(response: Response): Promise<FormError> {
  const fallback = { message: "Something went wrong. Try again." };
  const body: FormError | null = await response.json().catch(() => null);
  return response.status < 500 && typeof body?.message === "string" ? body : fallback;
}

export function FieldError({ name, error }: { name: string; error?: string }) {
  return error ? <p id={`${name}-error`} className="mt-1 text-sm text-red-800">{error}</p> : null;
}

export function fieldFeedback(name: string, error: FormError | null, hint?: string) {
  const invalid = Boolean(error?.fields?.[name]);
  return {
    "aria-invalid": invalid,
    "aria-describedby": [hint, invalid && `${name}-error`].filter(Boolean).join(" ") || undefined,
  };
}
