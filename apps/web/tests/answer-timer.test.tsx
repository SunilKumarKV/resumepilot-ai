import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AnswerTimer } from "../src/app/interview-practice/answer-timer";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("counts only after starting and keeps the elapsed time after stopping", () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  render(<AnswerTimer />);
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.getByText("Answer timer · 0:00")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Start timer" }));
  act(() => vi.advanceTimersByTime(2250));
  expect(screen.getByText("Answer timer · 0:02")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Stop timer" }));
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.getByText("Answer timer · 0:02")).toBeTruthy();
});
