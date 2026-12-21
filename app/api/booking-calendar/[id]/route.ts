import { adminSignedIn } from "@/lib/admin-auth";
import { bookingCalendarFile, canDownloadBookingCalendar } from "@/lib/booking-calendar-file";
import { readBookingRequests } from "@/lib/booking-requests";
import { bookingHasFuture, omahaToday } from "@/lib/availability";
import { brandId } from "@/lib/site-brand";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow" };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(request.url).searchParams.get("key");
  if (!brandId(id) || !(canDownloadBookingCalendar(id, token) || await adminSignedIn())) {
    return new Response("Calendar file unavailable", { status: 404, headers });
  }
  const result = await readBookingRequests().catch(() => null);
  if (!result) return new Response("Calendar file temporarily unavailable", { status: 503, headers });
  const booking = result.data.requests.find(item => item.id === id && item.status === "approved" && bookingHasFuture(item, omahaToday()));
  const content = booking && bookingCalendarFile(booking);
  if (!content) return new Response("Calendar file unavailable", { status: 404, headers });
  return new Response(content, { headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": 'attachment; filename="Omaha-Dog-Den-Booking.ics"' } });
}
