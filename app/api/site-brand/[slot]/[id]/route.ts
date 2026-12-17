import { get } from "@vercel/blob";
import { storageConfigured } from "@/lib/admin-store";
import { circleFavicon } from "@/lib/favicon-image";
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
    const body = slot === "favicon"
      ? await circleFavicon(Buffer.from(await new Response(image.stream).arrayBuffer()))
      : image.stream;
    return new Response(body, { headers: { ...headers, "Content-Type": "image/png" } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
