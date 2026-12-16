import { buttonStyles, inputStyles } from "./ui/styles";

export const inputClass = inputStyles;
export const buttonClass = buttonStyles();
export const linkClass = "font-semibold text-link underline underline-offset-4";

export type FormError = { message: string; fields?: Record<string, string | undefined> };

export async function readError(response: Response): Promise<FormError> {
  const fallback = { message: "Something went wrong. Try again." };
  const body: FormError | null = await response.json().catch(() => null);
  return response.status < 500 && typeof body?.message === "string" ? body : fallback;
}

export function FieldError({ name, error }: { name: string; error?: string }) {
  return error ? <p id={`${name}-error`} className="mt-1 text-sm text-danger">{error}</p> : null;
}

export function fieldFeedback(name: string, error: FormError | null, hint?: string) {
  const invalid = Boolean(error?.fields?.[name]);
  return {
    "aria-invalid": invalid,
    "aria-describedby": [hint, invalid && `${name}-error`].filter(Boolean).join(" ") || undefined,
  };
}
