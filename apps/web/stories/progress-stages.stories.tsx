import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ProgressStages } from "../src/components/ui/progress-stages";

export default { title: "UI/ProgressStages", component: ProgressStages } satisfies Meta<typeof ProgressStages>;
type Story = StoryObj<typeof ProgressStages>;

export const SingleStage: Story = { args: { stages: ["Uploading PDF"] } };
export const MultipleStages: Story = { args: { stages: ["Reading job requirements", "Scoring match"] } };
