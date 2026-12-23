import { describe, expect, it } from "bun:test";
import { addressSearchQueries, isShortMapLink, parseMapInput } from "../src/lib/map-input";

describe("parseMapInput coordinates", () => {
  it("accepts comma- and space-separated coordinate pairs", () => {
    expect(parseMapInput("56.7801, 23.6012")).toEqual({ lat: 56.7801, lng: 23.6012, label: "56.7801, 23.6012" });
    expect(parseMapInput("56.7801 23.6012")?.lat).toBe(56.7801);
  });

  it("accepts degree signs and hemispheres", () => {
    expect(parseMapInput("56.7801° N, 23.6012° E")).toMatchObject({ lat: 56.7801, lng: 23.6012 });
    expect(parseMapInput("33.86° S, 151.2° W")).toMatchObject({ lat: -33.86, lng: -151.2 });
  });

  it("rejects coordinates outside valid ranges", () => {
    expect(parseMapInput("91, 23")).toBeNull();
    expect(parseMapInput("56, 181")).toBeNull();
  });
});

describe("parseMapInput Google Maps links", () => {
  it("prefers exact place coordinates over the viewport and query", () => {
    const parsed = parseMapInput("https://www.google.com/maps/place/Valgunde+Track/@56.1,23.1,15z/data=!3d56.7801!4d23.6012?q=55,22");
    expect(parsed).toEqual({ lat: 56.7801, lng: 23.6012, label: "Valgunde Track" });
  });

  it("reads viewport coordinates and URL-decodes place names", () => {
    expect(parseMapInput("https://www.google.com/maps/place/Bi%C4%B7ernie%C4%B7i/@56.7801,23.6012,15z")).toEqual({
      lat: 56.7801, lng: 23.6012, label: "Biķernieķi",
    });
  });

  it.each(["q", "query", "ll"])("reads %s coordinates", (key) => {
    expect(parseMapInput(`https://maps.google.com/maps?${key}=56.7801,23.6012`)).toEqual({ lat: 56.7801, lng: 23.6012 });
  });

  it("recognises only HTTPS short links on the exact allowed hosts", () => {
    expect(isShortMapLink("https://maps.app.goo.gl/abc123")).toBe(true);
    expect(isShortMapLink("https://goo.gl/maps/abc123")).toBe(true);
    expect(isShortMapLink("http://maps.app.goo.gl/abc123")).toBe(false);
    expect(isShortMapLink("https://maps.app.goo.gl.evil.example/abc")).toBe(false);
  });
});

describe("addressSearchQueries", () => {
  it("retries without Baltic postcodes, then longest useful address parts", () => {
    expect(addressSearchQueries("A9, Valgundes pagasts, LV-3017")).toEqual([
      "A9, Valgundes pagasts, LV-3017",
      "A9, Valgundes pagasts",
      "Valgundes pagasts",
    ]);
  });

  it("caps a search at four requests and skips bare road codes", () => {
    expect(addressSearchQueries("P98, One long parish, Another place, Third village, 12345")).toEqual([
      "P98, One long parish, Another place, Third village, 12345",
      "P98, One long parish, Another place, Third village",
      "One long parish",
      "Another place",
    ]);
  });
});
