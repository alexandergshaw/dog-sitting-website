import { ampPreviewIssuedAt, ampResponseHeaders, fictionalBookingAvailability, pilotSender, productionGmailPilot } from "@/lib/booking-amp";
import { availabilityCopy } from "@/lib/booking-availability";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sender = pilotSender();
  const headers = sender && ampResponseHeaders(request, sender);
  const issuedAt = ampPreviewIssuedAt(id, new URL(request.url));
  if (!productionGmailPilot() || !headers || issuedAt === null) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ items: [availabilityCopy(fictionalBookingAvailability(Date.now(), issuedAt), 2)] }, { headers });
}
