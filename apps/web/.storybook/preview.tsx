import "geist/css/sans.css";
import "geist/css/mono.css";
import "../src/app/globals.css";
import { useEffect, type ReactNode } from "react";
import type { Preview } from "@storybook/nextjs-vite";

function Theme({ value, children }: { value: string; children: ReactNode }) {
  useEffect(() => {
    document.documentElement.dataset.theme = value;
    document.body.classList.add("bg-canvas", "text-ink", "font-sans");
    return () => {
      delete document.documentElement.dataset.theme;
      document.body.classList.remove("bg-canvas", "text-ink", "font-sans");
    };
  }, [value]);
  return <main>{children}</main>;
}

const preview: Preview = {
  globalTypes: {
    theme: { description: "Application color theme", toolbar: { icon: "paintbrush", items: ["light", "dark"] } },
  },
  initialGlobals: { theme: "light" },
  decorators: [(Story, context) => <Theme key={context.globals.theme} value={context.globals.theme}><Story /></Theme>],
  parameters: {
    a11y: { test: "error" },
    backgrounds: { disable: true },
    layout: "padded",
  },
};

export default preview;
