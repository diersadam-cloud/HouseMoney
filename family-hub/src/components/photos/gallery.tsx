"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Checkbox, Input } from "@/components/ui/field";
import { deletePhoto, updatePhoto, uploadPhotos } from "@/modules/photos/actions";

export interface GalleryPhoto { id: string; caption: string | null; onFrame: boolean; mine: boolean; createdAt: string }

export function PhotoGallery({ photos, canAdd, canManageAll }: { photos: GalleryPhoto[]; canAdd: boolean; canManageAll: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string>();
  const [msg, setMsg] = useState<string>();
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  return (
    <div className="space-y-4">
      {err && <Alert tone="danger">{err}</Alert>}
      {msg && <Alert tone="ok">{msg}</Alert>}
      {canAdd && (
        <form ref={form} className="flex flex-wrap items-end gap-2 rounded-2xl border border-line p-3" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await uploadPhotos(f);
            if (r.error) { setErr(r.error); setMsg(undefined); return; }
            setErr(undefined);
            setMsg(`Added ${r.added} ${r.added === 1 ? "photo" : "photos"}.${r.skipped?.length ? ` Skipped: ${r.skipped.join("; ")}` : ""}`);
            form.current?.reset();
            router.refresh();
          });
        }}>
          <label className="text-sm font-semibold">Photos
            <Input name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" required aria-label="Photos" />
          </label>
          <label className="text-sm font-semibold">Caption (optional)<Input name="caption" maxLength={200} aria-label="Caption" /></label>
          <Button type="submit" disabled={pending}><ImagePlus className="h-4 w-4" />{pending ? "Uploading…" : "Add photos"}</Button>
          <p className="w-full text-xs text-muted">JPEG, PNG or WebP, up to 20 MB each. Location and camera details are removed before saving.</p>
        </form>
      )}
      {photos.length === 0 ? <p className="text-muted">No photos yet.</p> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="photos">
          {photos.map((p) => <PhotoCard key={p.id} p={p} canEdit={p.mine || canManageAll} onError={setErr} />)}
        </ul>
      )}
    </div>
  );
}

function PhotoCard({ p, canEdit, onError }: { p: GalleryPhoto; canEdit: boolean; onError: (e: string) => void }) {
  const router = useRouter();
  const [caption, setCaption] = useState(p.caption ?? "");
  const [onFrame, setOnFrame] = useState(p.onFrame);
  const [pending, start] = useTransition();
  const save = (next: { caption: string; onFrame: boolean }) => start(async () => { const r = await updatePhoto(p.id, next); if (r.error) onError(r.error); else router.refresh(); });
  return (
    <li className="overflow-hidden rounded-2xl border border-line bg-card" data-testid="photo">
      {/* eslint-disable-next-line @next/next/no-img-element -- private, permission-checked route; no image optimizer */}
      <img src={`/api/photos/${p.id}`} alt={p.caption ?? "Family photo"} loading="lazy" className="aspect-[4/3] w-full object-cover" />
      <div className="space-y-2 p-2 text-sm">
        {canEdit ? (
          <>
            <Input value={caption} maxLength={200} placeholder="Caption" aria-label="Photo caption" onChange={(e) => setCaption(e.target.value)} onBlur={() => caption !== (p.caption ?? "") && save({ caption, onFrame })} />
            <div className="flex items-center justify-between gap-2">
              <Checkbox label="On the photo frame" checked={onFrame} disabled={pending} onChange={(e) => { setOnFrame(e.target.checked); save({ caption, onFrame: e.target.checked }); }} />
              <Button size="sm" variant="ghost" className="text-danger" aria-label="Delete photo" disabled={pending}
                onClick={() => { if (confirm("Delete this photo? This can't be undone.")) start(async () => { const r = await deletePhoto(p.id); if (r.error) onError(r.error); else router.refresh(); }); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </>
        ) : (
          <>{p.caption && <p>{p.caption}</p>}{!p.onFrame && <Badge>Not on the frame</Badge>}</>
        )}
      </div>
    </li>
  );
}
