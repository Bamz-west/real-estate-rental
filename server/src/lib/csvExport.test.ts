import { describe, it, expect } from "vitest";
import { escapeCsvCell, toCsv } from "./csvExport";

describe("escapeCsvCell", () => {
  it("returns empty string for null/undefined", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("passes through plain values unquoted", () => {
    expect(escapeCsvCell("hello")).toBe("hello");
    expect(escapeCsvCell(42)).toBe("42");
  });

  it("quotes and escapes values with commas, quotes, or newlines", () => {
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('she said "hi"')).toBe('"she said ""hi"""');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("neutralizes spreadsheet formula injection", () => {
    expect(escapeCsvCell("=1+1")).toBe("'=1+1");
    expect(escapeCsvCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(escapeCsvCell("-2")).toBe("'-2");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
  });

  it("escapes a formula AND quotes it when it also contains a comma", () => {
    expect(escapeCsvCell("=HYPERLINK(1,2)")).toBe('"\'=HYPERLINK(1,2)"');
  });

  it("serializes dates as ISO-8601 and booleans as 1/0", () => {
    expect(escapeCsvCell(new Date("2026-01-02T03:04:05.000Z"))).toBe("2026-01-02T03:04:05.000Z");
    expect(escapeCsvCell(true)).toBe("1");
    expect(escapeCsvCell(false)).toBe("0");
  });
});

describe("toCsv", () => {
  it("builds a header row plus data rows", () => {
    const csv = toCsv(["id", "name"], [[1, "Ada"], [2, "Bola"]]);
    expect(csv).toBe("id,name\n1,Ada\n2,Bola");
  });
});
