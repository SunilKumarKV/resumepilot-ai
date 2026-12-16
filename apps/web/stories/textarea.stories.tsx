import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Field } from "../src/components/ui/field";
import { Textarea } from "../src/components/ui/textarea";

export default {
  title: "UI/Textarea", component: Textarea, args: { rows: 3 },
  render: (args) => <Field label="Project contribution" hint="Describe your individual work."><Textarea {...args} /></Field>,
} satisfies Meta<typeof Textarea>;
type Story = StoryObj<typeof Textarea>;

export const Empty: Story = {};
export const Filled: Story = { args: { defaultValue: "I wrote the integration tests for the timetable form." } };
export const ReadOnly: Story = { args: { readOnly: true, defaultValue: "Saved project contribution." } };
export const Disabled: Story = { args: { disabled: true } };
