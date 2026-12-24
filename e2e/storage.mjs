import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import http from "node:http";
import undici from "undici";

const syntheticStore = "dogdenqatest";
const fixtureToken = "vercel_blob_rw_dogdenqatest_fixtureOnly";
const syntheticHostname = `${syntheticStore}.private.blob.vercel-storage.com`;

export async function privateBlobFixture() {
  const records = new Map();
  const operations = [];
  const remoteFetch = globalThis.fetch;
  const undiciFetch = undici.fetch;
  const originalDispatcher = undici.getGlobalDispatcher();
  const original = Object.fromEntries(["BLOB_READ_WRITE_TOKEN", "VERCEL_BLOB_API_URL"].map(k => [k, process.env[k]]));

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    function json(status, payload) {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(payload));
    }
    function reject(status, code) {
      json(status, { error: { code, message: "Isolated fixture rejection" } });
    }
    try {
      if (request.headers.authorization !== "Bearer " + fixtureToken) return reject(403, "forbidden");
      if (request.method === "GET") {
        const path = decodeURIComponent(url.pathname.slice(1));
        operations.push({ method: "GET", path });
        if (url.searchParams.get("cache") !== "0") return reject(400, "bad_request");
        const record = records.get(path);
        if (!record) return reject(404, "not_found");
        response.writeHead(200, { "Content-Type": record.type, "Content-Length": record.body.length, ETag: record.etag });
        response.end(record.body);
        return;
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      if (request.method === "PUT" && url.pathname === "/") {
        const path = url.searchParams.get("pathname");
        if (!path || request.headers["x-vercel-blob-access"] !== "private") return reject(400, "bad_request");
        operations.push({ method: "PUT", path });
        const existing = records.get(path);
        const conditional = request.headers["x-if-match"];
        if ((conditional && conditional !== existing?.etag) ||
            (existing && !conditional && request.headers["x-allow-overwrite"] !== "1")) {
          return reject(412, "precondition_failed");
        }
        const type = request.headers["x-content-type"] || request.headers["content-type"] || "application/octet-stream";
        const etag = '"' + createHash("sha256").update(body).digest("hex") + '"';
        records.set(path, { body, type, etag });
        const asset = `https://${syntheticHostname}/${path}`;
        json(200, { url: asset, downloadUrl: asset + "?download=1", pathname: path, contentType: type, etag });
        return;
      }
      if (request.method === "POST" && url.pathname === "/delete") {
        const parsed = JSON.parse(body.toString("utf8"));
        for (const path of parsed.urls) {
          operations.push({ method: "DELETE", path });
          records.delete(path);
        }
        json(200, {});
        return;
      }
      reject(405, "bad_request");
    } catch {
      if (!response.headersSent) reject(500, "unknown_error");
      else response.end();
    }
  });

  await new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", done);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  process.env.BLOB_READ_WRITE_TOKEN = fixtureToken;
  process.env.VERCEL_BLOB_API_URL = origin;
  // Intercept only our synthetic storage origin, including calls through
  // Next's compiled copies of the SDK and its ESM Undici import.
  undici.setGlobalDispatcher(new class extends undici.Dispatcher {
    dispatch(options, handler) {
      const destination = new URL(options.origin);
      return originalDispatcher.dispatch(
        destination.protocol === "https:" && destination.hostname === syntheticHostname
          ? { ...options, origin } : options,
        handler,
      );
    }
  }());
  globalThis.fetch = function fetchWithLocalFixture(input, options) {
    const destination = new URL(input instanceof Request ? input.url : input);
    if (destination.protocol === "https:" && destination.hostname === syntheticHostname) {
      assert(!(input instanceof Request), "unexpected fixture transport");
      return remoteFetch(origin + destination.pathname + destination.search, options);
    }
    return remoteFetch(input, options);
  };
  undici.fetch = function undiciWithLocalFixture(input, options) {
    const destination = new URL(input instanceof Request ? input.url : input);
    return destination.protocol === "https:" && destination.hostname === syntheticHostname
      ? undiciFetch(origin + destination.pathname + destination.search, options)
      : undiciFetch(input, options);
  };
  return {
    origin, records, operations,
    async close() {
      globalThis.fetch = remoteFetch;
      undici.fetch = undiciFetch;
      undici.setGlobalDispatcher(originalDispatcher);
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await new Promise(resolve => server.close(resolve));
    },
  };
}
