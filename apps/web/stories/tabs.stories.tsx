import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Tabs } from "../src/components/ui/tabs";

export default {
  title: "UI/Tabs", component: Tabs,
  args: { label: "Comparison evidence", items: [
    { value: "resume", label: "Resume", content: "JavaScript and React appear in the reviewed resume." },
    { value: "job", label: "Job", content: "JavaScript and Git are required." },
  ] },
} satisfies Meta<typeof Tabs>;
type Story = StoryObj<typeof Tabs>;

export const Default: Story = {};
export const JobSelected: Story = { args: { defaultValue: "job" } };
