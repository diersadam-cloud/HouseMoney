"use client";
import { useId, useState, useTransition } from "react";
import { DndContext, PointerSensor, KeyboardSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Minus, MoveHorizontal, MoveVertical, Plus, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { WIDGETS, type WidgetConfig, type WidgetType } from "@/lib/dashboard/registry";
import { saveLayout } from "@/modules/dashboard/actions";
import { cn } from "@/lib/utils";

/**
 * Responsive 12-column widget grid. View mode renders server-rendered widget content.
 * Edit mode (administrators): drag to reorder (mouse, touch, keyboard), resize with
 * large +/- controls, add and remove widgets, then save.
 */
export function DashboardGrid({ layoutId, widgets, rendered, canEdit, kiosk }: { layoutId: string | null; widgets: WidgetConfig[]; rendered: Record<string, React.ReactNode>; canEdit: boolean; kiosk?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [items, setItems] = useState(widgets);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const list = editing ? items : widgets;

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setItems((cur) => arrayMove(cur, cur.findIndex((w) => w.id === e.active.id), cur.findIndex((w) => w.id === e.over!.id)));
  };
  const resize = (id: string, dc: number, dr: number) =>
    setItems((cur) => cur.map((w) => {
      if (w.id !== id) return w;
      const min = WIDGETS[w.type].min;
      return { ...w, colSpan: Math.min(12, Math.max(min[0], w.colSpan + dc)), rowSpan: Math.min(8, Math.max(min[1], w.rowSpan + dr)) };
    }));
  const save = () => start(async () => {
    if (!layoutId) return;
    const r = await saveLayout(layoutId, items);
    if (r.error) setError(r.error);
    else { setEditing(false); setError(undefined); }
  });
  const add = (type: WidgetType) => {
    const [c, r] = WIDGETS[type].defaultSize;
    setItems((cur) => [...cur, { id: `new-${crypto.randomUUID()}`, type, colSpan: c, rowSpan: r, settings: {} }]);
    setAdding(false);
  };

  return (
    <div>
      {canEdit && layoutId && !kiosk && (
        <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
          {editing ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Add widget</Button>
              <Button variant="ghost" size="sm" onClick={() => { setItems(widgets); setEditing(false); }}>Cancel</Button>
              <Button size="sm" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save layout"}</Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => { setItems(widgets); setEditing(true); }}><Settings2 className="h-4 w-4" />Customize</Button>
          )}
        </div>
      )}
      {error && <Alert tone="danger" className="mb-4">{error}</Alert>}
      {list.length === 0 && !editing && <p className="py-16 text-center text-muted">This dashboard has no widgets yet.</p>}
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={list.map((w) => w.id)} strategy={rectSortingStrategy} disabled={!editing}>
          <div className={cn("grid grid-cols-1 gap-4 md:grid-cols-12", kiosk ? "auto-rows-[minmax(5rem,1fr)]" : "md:auto-rows-[5.5rem]")}>
            {list.map((w) => (
              <Tile key={w.id} w={w} editing={editing} onResize={resize} onRemove={(id) => setItems((cur) => cur.filter((x) => x.id !== id))}>
                {rendered[w.id] ?? <div className="flex h-full items-center justify-center rounded-[var(--radius-card)] border-2 border-dashed border-line bg-card/60 p-4 text-center text-muted">{WIDGETS[w.type].label}<br />Save to load this widget</div>}
              </Tile>
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title="Add a widget" wide>
          <ul className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(WIDGETS) as WidgetType[]).map((t) => (
              <li key={t}>
                <button type="button" onClick={() => add(t)} className="w-full rounded-2xl border border-line p-4 text-left hover:border-accent hover:bg-accent-soft">
                  <p className="font-semibold">{WIDGETS[t].label}</p>
                  <p className="text-sm text-muted">{WIDGETS[t].description}</p>
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Tile({ w, editing, children, onResize, onRemove }: { w: WidgetConfig; editing: boolean; children: React.ReactNode; onResize: (id: string, dc: number, dr: number) => void; onRemove: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: w.id, disabled: !editing });
  return (
    <div
      ref={setNodeRef}
      className={cn("relative min-h-[10rem] md:min-h-0", isDragging && "z-10 opacity-80")}
      style={{ gridColumn: `span ${w.colSpan} / span ${w.colSpan}`, gridRow: `span ${w.rowSpan} / span ${w.rowSpan}`, transform: CSS.Transform.toString(transform), transition }}
    >
      <div className={cn("h-full", editing && "pointer-events-none select-none opacity-90")}>{children}</div>
      {editing && (
        <div className="absolute inset-0 flex flex-col rounded-[var(--radius-card)] ring-2 ring-accent/60">
          <div className="flex items-center justify-between gap-2 rounded-t-[var(--radius-card)] bg-ink/75 p-2 text-white">
            <button type="button" className="inline-flex h-11 cursor-grab touch-none items-center gap-2 rounded-full px-3 font-semibold active:cursor-grabbing" {...attributes} {...listeners} aria-label={`Move ${WIDGETS[w.type].label}`}>
              <GripVertical className="h-5 w-5" />{WIDGETS[w.type].label}
            </button>
            <button type="button" onClick={() => onRemove(w.id)} className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/15" aria-label={`Remove ${WIDGETS[w.type].label}`}><Trash2 className="h-5 w-5" /></button>
          </div>
          <div className="mt-auto flex flex-wrap items-center justify-center gap-2 p-2">
            <SizeControl icon={<MoveHorizontal className="h-4 w-4" />} label="Width" value={w.colSpan} onMinus={() => onResize(w.id, -1, 0)} onPlus={() => onResize(w.id, 1, 0)} />
            <SizeControl icon={<MoveVertical className="h-4 w-4" />} label="Height" value={w.rowSpan} onMinus={() => onResize(w.id, 0, -1)} onPlus={() => onResize(w.id, 0, 1)} />
          </div>
        </div>
      )}
    </div>
  );
}

function SizeControl({ icon, label, value, onMinus, onPlus }: { icon: React.ReactNode; label: string; value: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-ink/75 p-1 text-white" role="group" aria-label={label}>
      <button type="button" onClick={onMinus} className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15" aria-label={`Decrease ${label.toLowerCase()}`}><Minus className="h-4 w-4" /></button>
      <span className="flex items-center gap-1 px-1 text-sm tabular">{icon}{value}</span>
      <button type="button" onClick={onPlus} className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15" aria-label={`Increase ${label.toLowerCase()}`}><Plus className="h-4 w-4" /></button>
    </div>
  );
}
