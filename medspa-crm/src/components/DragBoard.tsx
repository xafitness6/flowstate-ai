"use client";
// Native drag and drop. Children mark items with data-drag and targets with data-drop.
// Every drag action also has a keyboard path on the same screen (stage menu, Move form).
import { useEffect, useRef, useTransition } from "react";

export function DragBoard({ children, action, fields, targetName = "target" }: {
  children: React.ReactNode; action: (form: FormData) => Promise<void>; fields: Record<string, string>; targetName?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const held = useRef<{ el: HTMLElement; grab: number } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    root.current?.querySelectorAll<HTMLElement>("[data-drag]").forEach((el) => (el.draggable = true));
  });

  const zone = (e: React.DragEvent) => (e.target as HTMLElement).closest<HTMLElement>("[data-drop]");
  const clear = () => root.current?.querySelectorAll(".dropzone,.dragging").forEach((el) => el.classList.remove("dropzone", "dragging"));

  return (
    <div ref={root} aria-busy={pending} style={{ opacity: pending ? 0.6 : 1 }}
      onDragStart={(e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-drag]");
        if (!el) return;
        held.current = { el, grab: e.clientY - el.getBoundingClientRect().top };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", el.dataset.drag!);
        requestAnimationFrame(() => el.classList.add("dragging"));
      }}
      onDragOver={(e) => {
        const z = zone(e);
        if (!z || !held.current) return;
        e.preventDefault();
        root.current?.querySelectorAll(".dropzone").forEach((el) => el !== z && el.classList.remove("dropzone"));
        z.classList.add("dropzone");
      }}
      onDragEnd={clear}
      onDrop={(e) => {
        const z = zone(e), h = held.current;
        clear();
        held.current = null;
        if (!z || !h) return;
        e.preventDefault();
        const form = new FormData();
        for (const [k, v] of Object.entries(fields)) form.set(k, v);
        form.set("id", h.el.dataset.drag!);
        form.set(targetName, z.dataset.drop!);
        form.set("offset", String(Math.max(0, e.clientY - z.getBoundingClientRect().top - h.grab)));
        start(() => action(form));
      }}>
      {children}
    </div>
  );
}
