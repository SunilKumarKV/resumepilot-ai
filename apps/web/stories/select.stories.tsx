import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Field } from "../src/components/ui/field";
import { Select } from "../src/components/ui/select";

export default {
  title: "UI/Select", component: Select,
  render: (args) => <Field label="Application stage"><Select {...args}>
    <option value="to_apply">To Apply</option><option value="applied">Applied</option><option value="interview">Interview</option>
  </Select></Field>,
} satisfies Meta<typeof Select>;
type Story = StoryObj<typeof Select>;

export const Default: Story = {};
export const Selected: Story = { args: { defaultValue: "interview" } };
export const Disabled: Story = { args: { defaultValue: "applied", disabled: true } };
