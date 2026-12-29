import { gzipSync, gunzipSync } from "node:zlib";

// Keep the existing metadata shape for small records and read both formats.
// Reserve space for the metadata keys and serialization overhead.
const LIMIT = 47 * 1024;
const RAW_LIMIT = 8 * 1024 * 1024;
export class OversizedPursuit extends Error {}

export function encodePursuit(record: object): Record<string,string> {
  const pursuit = JSON.stringify(record);
  if (Buffer.byteLength(pursuit) > RAW_LIMIT) throw new OversizedPursuit();
  if (Buffer.byteLength(JSON.stringify({ pursuit })) <= LIMIT) return { pursuit };
  const pursuitGzip = gzipSync(pursuit).toString("base64");
  if (pursuitGzip.length > LIMIT) throw new OversizedPursuit();
  return { pursuitGzip };
}

export function decodePursuit(data: Record<string,unknown>): unknown {
  if (typeof data.pursuit === "string") return JSON.parse(data.pursuit);
  if (typeof data.pursuitGzip !== "string") return null;
  const decoded = gunzipSync(Buffer.from(data.pursuitGzip, "base64"), { maxOutputLength: RAW_LIMIT });
  return JSON.parse(decoded.toString("utf8"));
}