import { S3Client } from "@aws-sdk/client-s3";
import { Upload as AwsUpload } from "@aws-sdk/lib-storage";

// ─── FILE STORAGE (S3-compatible) ───────────────────────────
// One client for every upload in the app. Works with:
//
//   * Cloudflare R2 (the demo deployment): set S3_ENDPOINT to the account's
//     R2 endpoint, S3_PUBLIC_URL_BASE to the bucket's public URL (r2.dev or a
//     custom domain), and AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY to an R2
//     API token's keys. AWS_REGION may be left unset ("auto" is used).
//   * AWS S3: leave S3_ENDPOINT unset. URLs are whatever S3 returns, as before.
//
// Any other S3-compatible store (Backblaze B2, MinIO, Supabase Storage's S3
// endpoint) works the same way as R2.
//
// Why S3_PUBLIC_URL_BASE: with a custom endpoint, the SDK's `Location` is the
// private API URL (needs signed requests), not one a browser can load.

const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
const publicUrlBase = process.env.S3_PUBLIC_URL_BASE?.trim().replace(/\/+$/, "") || undefined;

export const s3Client = new S3Client({
  region: process.env.AWS_REGION || (endpoint ? "auto" : undefined),
  ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
});

function publicUrlFor(key: string, sdkLocation: string | undefined): string | undefined {
  if (publicUrlBase) {
    const path = key.split("/").map(encodeURIComponent).join("/");
    return `${publicUrlBase}/${path}`;
  }
  if (endpoint) {
    // A custom endpoint without a public base would store unloadable URLs.
    throw new Error("S3_PUBLIC_URL_BASE must be set when S3_ENDPOINT is set");
  }
  return sdkLocation;
}

type AwsUploadOptions = ConstructorParameters<typeof AwsUpload>[0];

// Drop-in for `Upload` from @aws-sdk/lib-storage: same constructor and
// `.done()`, but `Location` in the result is always a browser-loadable URL.
// Callers pass `client: s3Client` (or any client; this module's is used).
export class Upload {
  private readonly key: string;
  private readonly inner: AwsUpload;

  constructor(options: AwsUploadOptions) {
    this.key = String(options.params.Key ?? "");
    this.inner = new AwsUpload({ ...options, client: s3Client });
  }

  async done() {
    const result = await this.inner.done();
    const sdkLocation = (result as { Location?: string }).Location;
    return { ...result, Location: publicUrlFor(this.key, sdkLocation) };
  }
}
