import { revalidatePath } from "next/cache";
import { guestReply } from "@/lib/booking-requests";
import { siteUrl } from "@/lib/site";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const local = !process.env.VERCEL && (origin === "http://127.0.0.1:3487" || origin === "https://127.0.0.1:3488");
  const refused = () => Response.json({ status: "unavailable" }, { status: 400, headers });
  if ((origin !== siteUrl && !local) || request.headers.get("content-type") !== "application/json" ||
      Number(request.headers.get("content-length")) > 512) return refused();
  const input = await request.json().catch(() => null);
  if (!input || typeof input.token !== "string" || input.token.length > 100 ||
      (input.mode !== "preview" && input.mode !== "respond")) return refused();
  try {
    const result = await guestReply(input.token, input.mode);
    if (input.mode === "respond" && (result.status === "accepted" || result.status === "declined")) revalidatePath("/admin");
    return Response.json(result, { headers });
  } catch {
    return Response.json({ status: "busy" }, { status: 503, headers });
  }
}
