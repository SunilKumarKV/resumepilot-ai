"use client";

import { useEffect, useRef, useState, type FocusEvent, type FormEvent } from "react";

import { flushSync } from "react-dom";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Errors = Record<string, string | undefined>;

function isControl(element: EventTarget): element is Control {
  return element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;
}

function message(control: Control) {
  const blankText = (control instanceof HTMLTextAreaElement || control.type === "text") && !control.value.trim();
  if (control.validity.valueMissing || (control.required && blankText)) {
    return "Enter a value for this field.";
  }
  if (control.validity.typeMismatch && control.type === "email") return "Enter a valid email address.";
  return control.validationMessage || undefined;
}

export function useFormValidation(serverErrors?: Errors, pending = false) {
  const ref = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [changed, setChanged] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!pending && serverErrors) {
      const first = Array.from(ref.current?.elements ?? []).find(
        (element) => element instanceof HTMLElement && serverErrors[element.id],
      );
      if (first instanceof HTMLElement) first.focus();
    }
  }, [pending, serverErrors]);

  function update(event: FocusEvent<HTMLFormElement> | FormEvent<HTMLFormElement>, blur: boolean) {
    const control = event.target;
    if (!isControl(control) || !control.id || !control.willValidate) return;
    if (!blur) setChanged((previous) => ({ ...previous, [control.id]: true }));
    if (blur || control.id in errors) {
      const error = message(control);
      setErrors((previous) => ({ ...previous, [control.id]: error }));
    }
  }

  function validate(form: HTMLFormElement) {
    const controls = Array.from(form.elements).filter(isControl).filter((control) => control.id && control.willValidate);
    const nextErrors = Object.fromEntries(controls.map((control) => [control.id, message(control)]));
    const first = controls.find((control) => nextErrors[control.id]);
    if (first) {
      flushSync(() => setErrors(nextErrors));
      first.focus();
    } else {
      setErrors(nextErrors);
    }
    return !first;
  }

  const visibleErrors = Object.fromEntries(Object.entries(serverErrors ?? {}).filter(([id]) => !changed[id]));
  for (const [id, error] of Object.entries(errors)) {
    if (error) visibleErrors[id] = error;
  }

  return {
    formProps: {
      ref,
      noValidate: true,
      onBlur: (event: FocusEvent<HTMLFormElement>) => update(event, true),
      onChange: (event: FormEvent<HTMLFormElement>) => update(event, false),
    },
    fields: visibleErrors,
    validate,
    resetServerErrors: () => setChanged({}),
  };
}
