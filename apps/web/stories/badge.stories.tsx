import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Badge } from "../src/components/ui/badge";

export default { title: "UI/Badge", component: Badge } satisfies Meta<typeof Badge>;
type Story = StoryObj<typeof Badge>;

export const Neutral: Story = { args: { children: "Sample data" } };
export const Accent: Story = { args: { tone: "accent", children: "Published" } };
export const Danger: Story = { args: { tone: "danger", children: "High priority" } };
export const Warning: Story = { args: { tone: "warning", children: "Review needed" } };
