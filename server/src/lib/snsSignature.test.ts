import { describe, it, expect } from "vitest";
import { verifySnsSignature } from "./snsSignature";

// Negative-path coverage: the verifier must fail closed on anything that
// isn't a properly signed SNS message. (Positive-path verification requires
// a live AWS cert, so it's exercised in staging, not unit tests.)
describe("verifySnsSignature", () => {
  const base = {
    Type: "Notification",
    MessageId: "abc-123",
    TopicArn: "arn:aws:sns:eu-west-1:123456789012:ses-events",
    Message: "{}",
    Timestamp: "2026-06-12T00:00:00.000Z",
    SignatureVersion: "1",
  };

  it("rejects a message with no signature", async () => {
    expect(
      await verifySnsSignature({ ...base, SigningCertURL: "https://sns.eu-west-1.amazonaws.com/cert.pem" })
    ).toBe(false);
  });

  it("rejects a message with no cert URL", async () => {
    expect(await verifySnsSignature({ ...base, Signature: "Zm9v" })).toBe(false);
  });

  it("rejects a cert URL on a non-AWS host", async () => {
    expect(
      await verifySnsSignature({
        ...base,
        Signature: "Zm9v",
        SigningCertURL: "https://evil.example.com/cert.pem",
      })
    ).toBe(false);
  });

  it("rejects a cert URL that is http", async () => {
    expect(
      await verifySnsSignature({
        ...base,
        Signature: "Zm9v",
        SigningCertURL: "http://sns.eu-west-1.amazonaws.com/cert.pem",
      })
    ).toBe(false);
  });

  it("rejects a cert URL with a lookalike host", async () => {
    expect(
      await verifySnsSignature({
        ...base,
        Signature: "Zm9v",
        SigningCertURL: "https://sns.eu-west-1.amazonaws.com.evil.example/cert.pem",
      })
    ).toBe(false);
  });

  it("rejects an unknown message Type", async () => {
    expect(
      await verifySnsSignature({
        ...base,
        Type: "SomethingElse",
        Signature: "Zm9v",
        SigningCertURL: "https://sns.eu-west-1.amazonaws.com/cert.pem",
      })
    ).toBe(false);
  });
});
