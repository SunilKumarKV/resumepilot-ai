import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "../src/components/ui/button";

export default { title: "UI/Button", component: Button, args: { children: "Save comparison" } } satisfies Meta<typeof Button>;
type Story = StoryObj<typeof Button>;

export const Primary: Story = {};
export const Secondary: Story = { args: { variant: "secondary" } };
export const Accent: Story = { args: { variant: "accent" } };
export const Ghost: Story = { args: { variant: "ghost" } };
export const Danger: Story = { args: { variant: "danger", children: "Delete report" } };
export const Loading: Story = { args: { loading: true, children: "Saving…" } };
export const Disabled: Story = { args: { disabled: true } };
export const Sizes: Story = { render: () => <div className="flex flex-wrap items-center gap-3">
  <Button size="sm">Small</Button><Button size="md">Medium</Button><Button size="lg">Large</Button>
</div> };
