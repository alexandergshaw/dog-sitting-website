import { BlobPreconditionFailedError, get, put } from "@vercel/blob";

export type Document<T> = { data: T; revision: string };
const privateRead = { access: "private", useCache: false } as const;

export function storageConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

export async function readAdminDocument<T>(path: string, fallback: T): Promise<Document<T>> {
  const response = await get(path, { ...privateRead, abortSignal: AbortSignal.timeout(4000) });
  if (!response) return { data: fallback, revision: "" };
  if (response.statusCode !== 200) throw new Error("Could not read the admin document.");
  return {
    data: await new Response(response.stream).json() as T,
    revision: response.blob.etag,
  };
}

export async function writeAdminDocument<T>(path: string, data: T, revision: string) {
  try {
    await put(path, JSON.stringify(data), {
      access: "private",
      contentType: "application/json",
      allowOverwrite: revision !== "",
      ifMatch: revision || undefined,
      abortSignal: AbortSignal.timeout(8000),
    });
    return true;
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) return false;
    // The first write has no ETag yet. Check for a competing create on this path.
    if (!revision && await get(path, { ...privateRead, abortSignal: AbortSignal.timeout(4000) })) return false;
    throw error;
  }
}
