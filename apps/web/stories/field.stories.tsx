import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Field } from "../src/components/ui/field";
import { Input } from "../src/components/ui/input";

export default {
  title: "UI/Field", component: Field,
  args: { label: "Email", hint: "Use an address you can access.", children: <Input type="email" autoComplete="email" /> },
} satisfies Meta<typeof Field>;

type Story = StoryObj<typeof Field>;
export const WithHint: Story = {};
export const WithError: Story = { args: { error: "Enter a valid email address.", children: <Input type="email" defaultValue="candidate" /> } };
