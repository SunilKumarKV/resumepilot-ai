import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "../src/components/ui/button";
import { Tooltip } from "../src/components/ui/tooltip";

export default {
  title: "UI/Tooltip", component: Tooltip, args: { text: "See the exact score and supporting evidence.", children: <Button>Score details</Button> },
} satisfies Meta<typeof Tooltip>;
type Story = StoryObj<typeof Tooltip>;

export const Resting: Story = {};
export const Focused: Story = { play: async ({ canvas }) => { canvas.getByRole("button").focus(); } };
