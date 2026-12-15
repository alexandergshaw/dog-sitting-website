import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const sessionName = "dog_den_admin";
const sessionSeconds = 8 * 60 * 60;
const secure = process.env.NODE_ENV === "production";

function accessKey() {
  const value = process.env.DOG_DEN_ADMIN_ACCESS_KEY;
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

function hash(value: string) {
  return createHash("sha256").update(value).digest();
}

function signature(key: string, value: string) {
  return createHmac("sha256", key).update("omaha-dog-den-admin:" + value).digest("base64url");
}

export function adminConfigured() {
  return accessKey() !== null;
}

export async function adminSignedIn() {
  const key = accessKey();
  const token = (await cookies()).get(sessionName)?.value;
  if (!key || !token || !/^\d{10}\.[\w-]{22}\.[\w-]{43}$/.test(token)) return false;
  const [expires, nonce, mac] = token.split(".");
  return Number(expires) > Math.floor(Date.now() / 1000) &&
    timingSafeEqual(hash(mac), hash(signature(key, expires + "." + nonce)));
}

export async function startAdminSession(candidate: unknown) {
  const key = accessKey();
  if (!key || typeof candidate !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(candidate) ||
      !timingSafeEqual(hash(candidate), hash(key))) return false;
  const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
  const payload = expires + "." + randomBytes(16).toString("base64url");
  (await cookies()).set(sessionName, payload + "." + signature(key, payload), {
    httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: sessionSeconds,
  });
  return true;
}

export async function endAdminSession() {
  (await cookies()).set(sessionName, "", {
    httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: 0,
  });
}
