"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Trash2, X } from "lucide-react";
import { addPhoto, currentUserId, deletePhoto, listPhotos, type Photo } from "@/lib/photos";

export default function BuildingPhotos({ drawingId, buildingId }: { drawingId: string | null; buildingId: string }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Photo | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void currentUserId().then(setMe);
  }, []);

  useEffect(() => {
    if (!drawingId) return;
    let cancelled = false;
    setPhotos(null);
    listPhotos(drawingId, buildingId)
      .then((p) => !cancelled && setPhotos(p))
      .catch((e) => !cancelled && setError(e?.message ?? String(e)));
    return () => {
      cancelled = true;
    };
  }, [drawingId, buildingId]);

  async function upload(files: FileList | null) {
    if (!drawingId || !files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const f of Array.from(files)) await addPhoto(drawingId, buildingId, f);
      setPhotos(await listPhotos(drawingId, buildingId));
    } catch (e) {
      setError((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: Photo) {
    setOpen(null);
    try {
      await deletePhoto(p);
      setPhotos((list) => (list ?? []).filter((x) => x.id !== p.id));
    } catch (e) {
      setError((e as { message?: string })?.message ?? String(e));
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Photos</p>
        <button
          type="button"
          disabled={!drawingId || busy}
          onClick={() => input.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:text-slate-950 transition hover:bg-slate-700 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
          {busy ? "Uploading…" : "Add photo"}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          className="hidden"
          onChange={(e) => {
            void upload(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {photos === null && drawingId && !error && <p className="mt-2 text-xs text-slate-400">Loading…</p>}
      {photos?.length === 0 && <p className="mt-2 text-xs text-slate-400">No photos yet.</p>}
      {photos && photos.length > 0 && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          {photos.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setOpen(p)}
              className="aspect-square overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" className="h-full w-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4" onClick={() => setOpen(null)}>
          <div className="flex items-center justify-between text-white">
            <span className="text-xs text-white/70">{new Date(open.createdAt).toLocaleString()}</span>
            <div className="flex gap-2">
              {open.uploadedBy === me && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void remove(open);
                  }}
                  className="rounded-lg bg-white/10 p-2 hover:bg-red-600"
                  title="Delete photo"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              )}
              <button type="button" className="rounded-lg bg-white/10 p-2 hover:bg-white/20" title="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={open.url} alt="" className="m-auto max-h-full max-w-full rounded-lg object-contain" />
        </div>
      )}
    </div>
  );
}
