import { createHmac, timingSafeEqual } from "node:crypto";
import { siteUrl } from "./site";

export type Proposal = { id: string; reply?: "accepted" | "declined"; repliedAt?: number };
export type Proposals = Record<string, Proposal>;
export type ReplyResult =
  | { status: "ready" | "accepted" | "declined"; original: string; proposed: string; dropoff: string; pickup: string }
  | { status: "unavailable" | "busy" };

function signature(value: string) {
  const secret = process.env.DOG_DEN_ADMIN_ACCESS_KEY;
  return secret ? createHmac("sha256", secret).update("daycare-reply/v1:" + value).digest("base64url") : null;
}

// Each random proposal identity survives a split, but never a replacement.
// The fragment is excluded from HTTP request paths and referrer headers.
export function replyUrl(proposal: Proposal, choice: "accept" | "decline") {
  const value = choice + "." + proposal.id;
  const proof = signature(value);
  return proof ? siteUrl + "/daycare-reply#" + value + "." + proof : null;
}

export function readReplyToken(token: string) {
  const parts = /^(accept|decline)\.([a-f0-9-]{36})\.([a-zA-Z0-9_-]{43})$/.exec(token);
  if (!parts) return null;
  const [, choice, id, proof] = parts;
  const expected = signature(choice + "." + id);
  if (!expected || !timingSafeEqual(Buffer.from(proof), Buffer.from(expected))) return null;
  return { id, reply: choice === "accept" ? "accepted" as const : "declined" as const };
}
