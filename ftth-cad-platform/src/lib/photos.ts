import { supabase } from "./supabase";

const BUCKET = "photos";
const MAX_SIDE = 1600; // px: plenty to read a box label, ~200-400 KB as JPEG

export interface Photo {
  id: string;
  path: string;
  url: string; // signed, valid for an hour
  uploadedBy: string | null;
  createdAt: string;
}

/** Shrink a phone photo before upload: saves the engineer's data plan and storage. */
export async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read the photo"))), "image/jpeg", 0.8),
  );
}

export async function listPhotos(drawingId: string, buildingId: string): Promise<Photo[]> {
  const db = supabase();
  const { data, error } = await db
    .from("building_photos")
    .select("id, path, uploaded_by, created_at")
    .eq("drawing_id", drawingId)
    .eq("building_id", buildingId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  if (!data.length) return [];
  const signed = await db.storage.from(BUCKET).createSignedUrls(data.map((p) => p.path), 3600);
  if (signed.error) throw signed.error;
  const urls = new Map(signed.data.map((s) => [s.path, s.signedUrl]));
  return data.map((p) => ({
    id: p.id,
    path: p.path,
    url: urls.get(p.path) ?? "",
    uploadedBy: p.uploaded_by,
    createdAt: p.created_at,
  }));
}

export async function addPhoto(drawingId: string, buildingId: string, file: File): Promise<void> {
  const db = supabase();
  const blob = await shrink(file);
  const safeId = buildingId.replace(/[^\w.-]/g, "_");
  const path = `${drawingId}/${safeId}/${crypto.randomUUID()}.jpg`;
  const up = await db.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
  if (up.error) throw up.error;
  const row = await db.from("building_photos").insert({ drawing_id: drawingId, building_id: buildingId, path });
  if (row.error) {
    await db.storage.from(BUCKET).remove([path]);
    throw row.error;
  }
}

export async function deletePhoto(photo: Photo): Promise<void> {
  const db = supabase();
  const row = await db.from("building_photos").delete().eq("id", photo.id);
  if (row.error) throw row.error;
  await db.storage.from(BUCKET).remove([photo.path]);
}

let me: Promise<string | null> | null = null;
export function currentUserId(): Promise<string | null> {
  try {
    me ??= supabase()
      .auth.getUser()
      .then(({ data }) => data.user?.id ?? null)
      .catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
  return me;
}
