import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Card } from "../src/components/ui/card";
import { Badge } from "../src/components/ui/badge";

export default { title: "UI/Card", component: Card } satisfies Meta<typeof Card>;
type Story = StoryObj<typeof Card>;

export const Default: Story = { args: { children: <h2 className="font-semibold">Resume review</h2> } };
export const WithStatus: Story = { args: { children: <>
  <h2 className="mb-2 font-semibold">Junior Developer</h2>
  <Badge>Sample data</Badge>
</> } };
