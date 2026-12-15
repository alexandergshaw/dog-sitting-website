import { get } from "@vercel/blob";
import { adminSignedIn } from "@/lib/admin-auth";
import { storageConfigured } from "@/lib/admin-store";
import { readPhotoLibrary } from "@/lib/site-content";
import { photoIsPublic } from "@/lib/site-photos";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) || !storageConfigured()) {
    return new Response(null, { status: 404, headers });
  }
  try {
    const library = (await readPhotoLibrary()).data;
    if (!library.uploaded.some((photo) => photo.id === id) ||
        (!photoIsPublic(id, library.selected) && !await adminSignedIn())) {
      return new Response(null, { status: 404, headers });
    }
    const image = await get("photos/uploads/" + id + ".webp", {
      access: "private", useCache: false, abortSignal: AbortSignal.timeout(4000),
    });
    if (!image || image.statusCode !== 200) return new Response(null, { status: 404, headers });
    return new Response(image.stream, { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
