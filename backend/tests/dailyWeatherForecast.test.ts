import { afterEach, describe, expect, it, vi } from "vitest";
import { executeDailyWeatherForecast } from "../src/ai/tools.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("daily weather forecast enrichment", () => {
  it("groups forecast intervals by the destination's local date", async () => {
    vi.stubEnv("OPENWEATHER_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        city: { timezone: 19_800 },
        list: [
          {
            dt: Date.UTC(2026, 2, 1, 21, 0) / 1000,
            main: { temp: 1, temp_min: -2, temp_max: 3 },
            weather: [{ description: "clear sky" }],
            pop: 0.1
          },
          {
            dt: Date.UTC(2026, 2, 2, 0, 0) / 1000,
            main: { temp: 2, temp_min: -1, temp_max: 4 },
            weather: [{ description: "clear sky" }],
            pop: 0.4
          }
        ]
      })
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(executeDailyWeatherForecast(
      { latitude: 26.9124, longitude: 75.7873 },
      "2026-03-02",
      2
    )).resolves.toEqual([
      {
        day: 1,
        date: "2026-03-02",
        status: "available",
        condition: "clear sky",
        minTemperatureC: -2,
        maxTemperatureC: 4,
        peakPrecipitationChance: 40
      },
      { day: 2, date: "2026-03-03", status: "not_yet_available" }
    ]);

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("returns explicit unavailable days when the provider request fails", async () => {
    vi.stubEnv("OPENWEATHER_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));

    await expect(executeDailyWeatherForecast(
      { latitude: 26.9124, longitude: 75.7873 },
      "2026-03-02",
      2
    )).resolves.toEqual([
      { day: 1, date: "2026-03-02", status: "unavailable" },
      { day: 2, date: "2026-03-03", status: "unavailable" }
    ]);
  });

  it("marks the forecast unavailable when the API key is missing", async () => {
    vi.stubEnv("OPENWEATHER_API_KEY", "");

    await expect(executeDailyWeatherForecast(
      { latitude: 26.9124, longitude: 75.7873 },
      "2026-03-02",
      1
    )).resolves.toEqual([
      { day: 1, date: "2026-03-02", status: "unavailable" }
    ]);
  });

  it("does not request forecasts for malformed trip dates", async () => {
    vi.stubEnv("OPENWEATHER_API_KEY", "test-key");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(executeDailyWeatherForecast(
      { latitude: 26.9124, longitude: 75.7873 },
      "2026-02-30",
      1
    )).resolves.toEqual([]);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
