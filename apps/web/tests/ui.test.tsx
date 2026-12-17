import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Button } from "../src/components/ui/button";
import { Field } from "../src/components/ui/field";
import { Dialog } from "../src/components/ui/dialog";
import { Tabs } from "../src/components/ui/tabs";
import { useFormValidation } from "../src/components/ui/use-form-validation";
import { ThemeToggle } from "../src/components/theme-toggle";
import { CommandPalettePanel } from "../src/components/command-palette-panel";
import { Tailoring } from "../src/app/compare/workspace/workspace";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("../src/lib/workspace-transition", () => ({ navigateWithTransition: (_path: string, navigate: () => void) => navigate() }));
beforeEach(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("loading button is busy and prevents duplicate activation", async () => {
  const onClick = vi.fn();
  render(<Button loading onClick={onClick}>Save</Button>);
  const button = screen.getByRole("button", { name: "Save" });
  await userEvent.click(button);
  expect(button.getAttribute("aria-busy")).toBe("true");
  expect(onClick).not.toHaveBeenCalled();
});

test("field error and hint are attached to the control", () => {
  render(<Field label="Email" hint="Use your account email." error="Enter a valid email."><input /></Field>);
  const field = screen.getByLabelText("Email");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(field.getAttribute("aria-describedby")?.split(" ").map((id) => document.getElementById(id)?.textContent))
    .toEqual(["Use your account email.", "Enter a valid email."]);
});

test("dialog handles cancel and restores focus", async () => {
  function Example() {
    const [open, setOpen] = useState(false);
    return <><button onClick={() => setOpen(true)}>Open</button><Dialog open={open} onOpenChange={setOpen} title="Confirm">
      <button data-dialog-initial-focus="">Continue</button>
    </Dialog></>;
  }
  render(<Example />);
  const trigger = screen.getByRole("button", { name: "Open" });
  await userEvent.click(trigger);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Continue" }));
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

test("tabs move selection and focus with arrows and Home", async () => {
  render(<Tabs label="Comparison" items={[{ value: "a", label: "Before", content: "Before score" }, { value: "b", label: "After", content: "After score" }]} />);
  await userEvent.tab();
  await userEvent.keyboard("{ArrowRight}");
  expect(screen.getByRole("tabpanel").textContent).toBe("After score");
  expect(document.activeElement).toBe(screen.getByRole("tab", { name: "After", selected: true }));
  await userEvent.keyboard("{Home}");
  expect(screen.getByRole("tabpanel").textContent).toBe("Before score");
});

test("form focuses the first invalid field and clears its error on correction", async () => {
  const submit = vi.fn();
  function Example() {
    const { formProps, fields, validate } = useFormValidation();
    return <form {...formProps} onSubmit={(event) => { event.preventDefault(); if (validate(event.currentTarget)) submit(); }}>
      <Field label="Email" error={fields.email}><input id="email" type="email" required /></Field>
      <button>Submit</button>
    </form>;
  }
  const user = userEvent.setup();
  render(<Example />);
  await user.click(screen.getByRole("button"));
  const field = screen.getByLabelText("Email");
  expect(document.activeElement).toBe(field);
  expect(field.getAttribute("aria-invalid")).toBe("true");
  await user.type(field, "candidate@example.test");
  expect(field.hasAttribute("aria-invalid")).toBe(false);
  await user.click(screen.getByRole("button"));
  expect(submit).toHaveBeenCalledOnce();
});

test("theme persists across mounts", async () => {
  const first = render(<ThemeToggle />);
  await userEvent.selectOptions(screen.getByLabelText("Color theme"), "dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  first.unmount();
  render(<ThemeToggle />);
  expect((screen.getByLabelText("Color theme") as HTMLSelectElement).value).toBe("dark");
});

test("command palette selects a result with the keyboard", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
  const close = vi.fn();
  render(<CommandPalettePanel close={close} />);
  const input = screen.getByRole("combobox");
  expect(document.activeElement).toBe(input);
  await userEvent.keyboard("{ArrowDown}{Enter}");
  expect(close).toHaveBeenCalledOnce();
  expect(push).toHaveBeenCalledWith("/compare");
});

test("tailoring shows the original and supports reject, reset, and accept all", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ provider: "fake" }))
    .mockResolvedValueOnce(Response.json({ revision: "1", gaps: [], suggestions: [{ kind: "summary", factId: "fact", original: "Original", text: "Edited", evidence: [] }] })));
  render(<Tailoring selection={{ resumeId: "resume", jobId: "job", jobSource: "sample" }} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Generate draft" }));
  await waitFor(() => expect(screen.getByText("Original", { exact: true })).toBeTruthy());
  await user.click(screen.getByRole("button", { name: "Reject", exact: true }));
  expect(screen.getByRole("status").textContent).toMatch(/rejected/i);
  await user.click(screen.getByRole("button", { name: "Reset decisions" }));
  expect(screen.getByRole("status").textContent).toMatch(/pending/i);
  await user.click(screen.getByRole("button", { name: "Accept all suggestions" }));
  expect(screen.getByRole("status").textContent).toMatch(/accepted/i);
});
