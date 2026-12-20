import { timingSafeEqual } from "node:crypto";

export function scheduledJobAuthorized(request: Request, secret: string | undefined) {
  if (!secret || secret.length < 32) return false;
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(request.headers.get("Authorization") ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
