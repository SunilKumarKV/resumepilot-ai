import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Field } from "../src/components/ui/field";
import { Input } from "../src/components/ui/input";

export default {
  title: "UI/Input", component: Input, args: { placeholder: "e.g. QA trainee" },
  render: (args) => <Field label="Target job title"><Input {...args} /></Field>,
} satisfies Meta<typeof Input>;
type Story = StoryObj<typeof Input>;

export const Empty: Story = {};
export const Filled: Story = { args: { defaultValue: "QA trainee" } };
export const Disabled: Story = { args: { disabled: true, defaultValue: "QA trainee" } };
