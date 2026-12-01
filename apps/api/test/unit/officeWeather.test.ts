import { describe, it, expect } from "vitest";
import { cellOf, nearestReport, readSky, HALIFAX } from "../../src/lib/officeWeather";

// The office's window (2026-12-01): the sky where a member is, from
// Environment Canada's city pages.
const city = (id: string, name: string, lon: number, lat: number, cc: object | null) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [lon, lat] },
  properties: {
    identifier: id,
    name: { en: name, fr: name },
    currentConditions: cc ?? {},
    riseSet: { sunrise: { en: "2026-12-01T11:31:00Z" }, sunset: { en: "2026-12-01T20:36:00Z" } },
  },
});

describe("the office window's weather", () => {
  it("asks about half a degree, never the exact place, and Halifax outside Canada", () => {
    expect(cellOf("44.6488", "-63.5752")).toEqual({ lat: 44.5, lon: -63.5 });
    expect(cellOf("51.5", "-0.12")).toEqual({ lat: 44.5, lon: -63.5 });
    expect(cellOf("nonsense", undefined)).toEqual(cellOf(HALIFAX.lat, HALIFAX.lon));
  });

  it("reads the nearest city that is reporting, in the service's own words", () => {
    const geo = {
      features: [
        city("ns-30", "Lunenburg", -64.3, 44.38, null),
        // A reading with no words, nearer than Halifax: passed over for one that says.
        city("ns-1", "Chester", -64.24, 44.54, { temperature: { value: { en: 1.5 } } }),
        city("ns-19", "Halifax", -63.6, 44.65, {
          condition: { en: "Light Snow" },
          temperature: { value: { en: -2.4 } },
          wind: { speed: { value: { en: 24 } }, bearing: { value: { en: 300 } } },
          iconCode: { value: 16 },
          timestamp: { en: "2026-12-01T12:00:00Z" },
        }),
        city("nb-23", "Moncton", -64.78, 46.09, {
          condition: { en: "Sunny" },
          temperature: { value: { en: 1 } },
        }),
      ],
    };
    const w = nearestReport(geo, { lat: 44.5, lon: -64 })!;
    expect(w.place).toBe("Halifax, NS");
    expect(w.condition).toBe("Light Snow");
    expect(w.tempC).toBe(-2.4);
    expect(w.windKmh).toBe(24);
    expect(w.windFrom).toBe(300);
    expect(w.precip).toBe("snow");
    expect(w.amount).toBeLessThan(0.5);
    expect(w.cloud).toBeGreaterThan(0.85);
    expect(w.sunset).toBe("2026-12-01T20:36:00Z");
  });

  it("turns the service's words into a sky", () => {
    expect(readSky("Sunny", 0)).toMatchObject({ cloud: 0, precip: "none", fog: 0, thunder: false });
    expect(readSky("Mostly Cloudy", 3).cloud).toBeCloseTo(0.72);
    expect(readSky("Heavy Rain", 13)).toMatchObject({ precip: "rain", amount: 1 });
    expect(readSky("Light Freezing Rain", 14).precip).toBe("mix");
    expect(readSky("Light Rain and Snow", 15).precip).toBe("mix");
    expect(readSky("Fog", 24)).toMatchObject({ fog: 0.8, precip: "none" });
    expect(readSky("Thunderstorm with light rainshowers", 19)).toMatchObject({
      thunder: true,
      precip: "rain",
    });
    expect(readSky("", 17).precip).toBe("snow");
  });
});
