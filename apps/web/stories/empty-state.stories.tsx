import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { EmptyState } from "../src/components/ui/empty-state";

export default { title: "UI/EmptyState", component: EmptyState } satisfies Meta<typeof EmptyState>;
type Story = StoryObj<typeof EmptyState>;

export const LinkAction: Story = { args: { message: "No resumes uploaded yet.", action: { label: "Upload a resume", href: "/resumes" } } };
export const ButtonAction: Story = { args: { message: "No applications in this stage.", action: { label: "Show all stages", onClick: () => {} } } };
