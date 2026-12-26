import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@aws-sdk/lib-storage", () => ({
  Upload: class {
    constructor(public opts: { params: { Key: string } }) {}
    async done() {
      return { Location: `https://private-api.example/bucket/${this.opts.params.Key}` };
    }
  },
}));

const ENV_KEYS = ["S3_ENDPOINT", "S3_PUBLIC_URL_BASE", "AWS_REGION"] as const;
const saved: Record<string, string | undefined> = {};

async function load() {
  vi.resetModules();
  return import("./storage");
}

describe("storage Upload", () => {
  beforeEach(() => {
    for (const k of ENV_KEYS) saved[k] = process.env[k];
  });
  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("returns the public URL (R2-style config)", async () => {
    process.env.S3_ENDPOINT = "https://acct.r2.cloudflarestorage.com";
    process.env.S3_PUBLIC_URL_BASE = "https://pub-abc.r2.dev/";
    const { Upload, s3Client } = await load();
    const r = await new Upload({
      client: s3Client,
      params: { Bucket: "b", Key: "properties/1-my photo.webp", Body: "x" },
    }).done();
    expect(r.Location).toBe("https://pub-abc.r2.dev/properties/1-my%20photo.webp");
  });

  it("keeps the SDK URL on plain AWS S3", async () => {
    delete process.env.S3_ENDPOINT;
    delete process.env.S3_PUBLIC_URL_BASE;
    const { Upload, s3Client } = await load();
    const r = await new Upload({ client: s3Client, params: { Bucket: "b", Key: "a/b.png", Body: "x" } }).done();
    expect(r.Location).toBe("https://private-api.example/bucket/a/b.png");
  });

  it("refuses a custom endpoint with no public URL base", async () => {
    process.env.S3_ENDPOINT = "https://acct.r2.cloudflarestorage.com";
    delete process.env.S3_PUBLIC_URL_BASE;
    const { Upload, s3Client } = await load();
    await expect(
      new Upload({ client: s3Client, params: { Bucket: "b", Key: "k", Body: "x" } }).done()
    ).rejects.toThrow(/S3_PUBLIC_URL_BASE/);
  });
});
