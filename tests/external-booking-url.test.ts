import { describe, expect, it } from "bun:test";
import { externalBookingUrl } from "../src/lib/tracks";

describe("externalBookingUrl", () => {
  it("normalizes a bare venue domain to HTTPS", () => {
    const url = externalBookingUrl("www.example.com/book");
    expect(url?.href).toBe("https://www.example.com/book");
    expect(url?.hostname).toBe("www.example.com");
  });

  it("rejects invalid and non-HTTP links", () => {
    expect(externalBookingUrl("not a valid URL")).toBeNull();
    expect(externalBookingUrl("ftp://example.com/book")).toBeNull();
    expect(externalBookingUrl("javascript:alert(1)")).toBeNull();
    expect(externalBookingUrl("")).toBeNull();
  });
});
