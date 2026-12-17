import { beforeEach, describe, expect, it, vi } from "vitest";
import { BlobPreconditionFailedError, get, head, put } from "@vercel/blob";
import { readAdminDocument, writeAdminDocument } from "./admin-store";

vi.mock("@vercel/blob", () => ({
  BlobPreconditionFailedError: class extends Error {},
  get: vi.fn(),
  head: vi.fn(),
  put: vi.fn(),
}));

const path = "calendar/booking-requests-v1.json";
const data = { requests: ["existing"] };
const response = (etag: string) => ({
  statusCode: 200, blob: { etag }, stream: Response.json(data).body,
}) as NonNullable<Awaited<ReturnType<typeof get>>>;

beforeEach(() => { vi.resetAllMocks(); });

describe("private admin document revisions", () => {
  it("uses the corresponding strong tag of a compressed response for conditional writes", async () => {
    vi.mocked(get).mockResolvedValue(response('W/"current"'));
    vi.mocked(head).mockResolvedValue({ etag: '"current"' } as Awaited<ReturnType<typeof head>>);
    const observed = await readAdminDocument(path, { requests: [] });
    expect(observed).toEqual({ data, revision: '"current"' });
    expect(await writeAdminDocument(path, data, observed.revision)).toBe(true);
    expect(put).toHaveBeenCalledWith(path, JSON.stringify(data), expect.objectContaining({
      allowOverwrite: true, ifMatch: '"current"',
    }));
  });

  it("rejects a body whose strong revision changed during the read", async () => {
    vi.mocked(get).mockResolvedValue(response('W/"stale"'));
    vi.mocked(head).mockResolvedValue({ etag: '"different"' } as Awaited<ReturnType<typeof head>>);
    await expect(readAdminDocument(path, {})).rejects.toThrow("changed while reading");
    expect(put).not.toHaveBeenCalled();
  });

  it("does not look up an already-strong revision or overwrite after a conflict", async () => {
    vi.mocked(get).mockResolvedValue(response('"current"'));
    const observed = await readAdminDocument(path, {});
    expect(head).not.toHaveBeenCalled();
    vi.mocked(put).mockRejectedValue(new BlobPreconditionFailedError());
    expect(await writeAdminDocument(path, data, observed.revision)).toBe(false);
    expect(put).toHaveBeenCalledTimes(1);
  });
});
