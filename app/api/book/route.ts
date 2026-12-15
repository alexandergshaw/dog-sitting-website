import { contactEmail } from "@/lib/site";

export function POST() {
  return Response.json(
    { error: "Online booking has moved to email.", contactEmail },
    { status: 410 },
  );
}
