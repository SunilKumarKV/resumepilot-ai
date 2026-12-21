"use client";

import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";

export function AnswerTimer() {
  const [started, setStarted] = useState<number>();
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (started === undefined) return;
    const timer = window.setInterval(() => setElapsed(Math.floor((performance.now() - started) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [started]);

  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <span className="tabular-nums">Answer timer · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</span>
    <Button variant="secondary" size="sm" onClick={() => {
      if (started === undefined) {
        setElapsed(0);
        setStarted(performance.now());
      } else {
        setElapsed(Math.floor((performance.now() - started) / 1000));
        setStarted(undefined);
      }
    }}>{started === undefined ? "Start timer" : "Stop timer"}</Button>
  </div>;
}
