import { get } from "@vercel/blob";
import { storageConfigured } from "@/lib/admin-store";
import { brandBlob, brandId, brandSlot, readBrand } from "@/lib/site-brand";

const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ slot: string; id: string }> }) {
  const { slot, id } = await params;
  const unavailable = () => new Response(null, { status: 404, headers });
  if (!brandSlot(slot) || !brandId(id) || !storageConfigured()) return unavailable();

  try {
    if ((await readBrand()).data[slot] !== id) return unavailable();
    const image = await get(brandBlob(slot, id), {
      access: "private", useCache: false, abortSignal: AbortSignal.timeout(4000),
    });
    if (!image || image.statusCode !== 200) return unavailable();
    return new Response(image.stream, { headers: { ...headers, "Content-Type": "image/png" } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
