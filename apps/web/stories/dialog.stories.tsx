import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "../src/components/ui/button";
import { Dialog } from "../src/components/ui/dialog";

function DialogExample({ placement, dismissible = true }: Pick<React.ComponentProps<typeof Dialog>, "placement" | "dismissible">) {
  const [open, setOpen] = useState(false);
  return <>
    <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>Review changes</Button>
    <Dialog open={open} onOpenChange={setOpen} placement={placement} dismissible={dismissible}
      title="Review changes" description="Check the report before saving it.">
      <Button data-dialog-initial-focus onClick={() => setOpen(false)}>Done</Button>
    </Dialog>
  </>;
}

export default { title: "UI/Dialog", component: DialogExample } satisfies Meta<typeof DialogExample>;
type Story = StoryObj<typeof DialogExample>;
export const Centered: Story = {};
export const BottomSheet: Story = { args: { placement: "bottom" } };
export const ExplicitDismissal: Story = { args: { dismissible: false } };
