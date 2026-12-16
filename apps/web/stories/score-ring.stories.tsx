import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ScoreRing } from "../src/components/ui/score-ring";

export default { title: "UI/ScoreRing", component: ScoreRing, args: { label: "Job Match Score" } } satisfies Meta<typeof ScoreRing>;
type Story = StoryObj<typeof ScoreRing>;

export const High: Story = { args: { score: 85 } };
export const Medium: Story = { args: { score: 58 } };
export const Low: Story = { args: { score: 24 } };
export const Unscored: Story = { args: { score: null } };
export const Compact: Story = { args: { score: 85, compact: true } };
