import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InlineDiff } from "../src/components/ui/inline-diff";

export default { title: "UI/InlineDiff", component: InlineDiff } satisfies Meta<typeof InlineDiff>;
type Story = StoryObj<typeof InlineDiff>;

export const Replacement: Story = { args: {
  original: "Helped test the timetable.",
  suggested: "Wrote integration tests for the timetable.",
} };
export const Unchanged: Story = { args: { original: "Built the timetable form.", suggested: "Built the timetable form." } };
