"use client";

import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDraggable, useDroppable,
  useSensor, useSensors, useDndMonitor, type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { useCallback, useId, useRef, type ReactNode } from "react";

export function reorder<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

const keyboardCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  if (event.code !== "ArrowDown" && event.code !== "ArrowUp") return;
  event.preventDefault();
  const index = Number(context.over?.id ?? context.active?.id);
  const rectangle = context.droppableRects.get(index + (event.code === "ArrowDown" ? 1 : -1));
  const current = context.collisionRect;
  if (!current || !rectangle) return;
  return {
    x: rectangle.left + (rectangle.width - current.width) / 2,
    y: rectangle.top + (rectangle.height - current.height) / 2,
  };
};

export function ReorderGroup({ labels, onMove, children }: {
  labels: string[]; onMove: (from: number, to: number) => void; children: ReactNode;
}) {
  const id = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates, scrollBehavior: "auto" }),
  );
  return <DndContext id={id} sensors={sensors} collisionDetection={(args) => args.pointerCoordinates ? pointerWithin(args) : closestCenter(args)}
    accessibility={{ announcements: {
      onDragStart: ({ active }) => `Picked up ${labels[Number(active.id)]}.`,
      onDragOver: ({ over }) => over ? `Position ${Number(over.id) + 1} of ${labels.length}.` : "Outside the list.",
      onDragEnd: ({ active, over }) => over ? `${labels[Number(active.id)]} dropped at position ${Number(over.id) + 1}.` : "Order unchanged.",
      onDragCancel: () => "Reordering cancelled.",
    } }}
    onDragEnd={({ active, over }) => {
      if (over && active.id !== over.id) onMove(Number(active.id), Number(over.id));
    }}>
    {children}
  </DndContext>;
}

export function ReorderItem({ index, label, children }: { index: number; label: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: index });
  const { setNodeRef: setHandleRef, attributes, listeners, isDragging } = useDraggable({ id: index });
  const card = useRef<HTMLDivElement>(null);
  const attach = useCallback((element: HTMLDivElement | null) => { card.current = element; setNodeRef(element); }, [setNodeRef]);
  useDndMonitor({
    onDragEnd({ active, over }) {
      if (over?.id !== index || active.id === over.id) return;
      requestAnimationFrame(() => {
        const element = card.current;
        if (!element?.animate || document.documentElement.dataset.motion === "reduce" ||
            matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        element.animate([{ transform: "scale(0.985)" }, { transform: "none" }], {
          duration: 200, easing: getComputedStyle(element).getPropertyValue("--motion-spring").trim() || "ease-out",
        });
      });
    },
  });
  return <div ref={attach} className={isOver ? "rounded-xl outline outline-2 outline-focus" : undefined}>
    <button type="button" ref={setHandleRef} {...attributes} {...listeners}
      aria-label={`Reorder ${label}`}
      className={`inline-flex min-h-11 touch-none items-center gap-1 rounded px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}>
      <GripVertical size={16} aria-hidden="true" /> Reorder
    </button>
    {children}
  </div>;
}
