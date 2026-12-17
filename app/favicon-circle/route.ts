import { readFile } from "node:fs/promises";
import path from "node:path";
import { circleFavicon } from "@/lib/favicon-image";

export async function GET() {
  const source = await readFile(path.join(process.cwd(), "public", "omaha-dog-den-logo-transparent.png"));
  return new Response(await circleFavicon(source), {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
  });
}
