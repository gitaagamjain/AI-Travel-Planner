// backend/src/ai/tools.ts

import { Type, type FunctionDeclaration } from "@google/genai";

// --- 1. TAVILY WEB SEARCH TOOL ---
export const webSearchDeclaration: FunctionDeclaration = {
  name: "web_search",
  description: "Search the web for hotel prices, hidden gem restaurants, travel logistics, and live event information.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: { 
        type: Type.STRING,
        description: "The search query. Combine multiple variables if possible to save searches." 
      },
    },
    required: ["query"],
  },
};

export async function executeWebSearch(query: string) {
  if (!process.env.TAVILY_API_KEY) {
    console.error("Missing TAVILY_API_KEY");
    return "Web search is currently unavailable.";
  }

  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.TAVILY_API_KEY}`
      },
      body: JSON.stringify({ query, search_depth: "basic" })
    });
    
    if (!response.ok) {
      return `Web search failed with status ${response.status}`;
    }
    
    const data = await response.json();
    if (!data.results || data.results.length === 0) {
      return "No relevant search results found.";
    }

    return data.results.map((r: any) => r.content).join("\n");
  } catch (error) {
    console.error("Tavily search error:", error);
    return "An error occurred while searching the web.";
  }
}

// --- 2. OPENWEATHER TOOL ---
export const weatherDeclaration: FunctionDeclaration = {
  name: "get_weather",
  description: "Get the current weather conditions, temperature, and humidity for a specific city.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      city: { 
        type: Type.STRING,
        description: "The name of the city, e.g., 'Jaipur'" 
      },
    },
    required: ["city"],
  },
};

export async function executeWeatherCheck(city: string) {
  if (!process.env.OPENWEATHER_API_KEY) {
    console.error("Missing OPENWEATHER_API_KEY");
    return "Weather data is currently unavailable.";
  }

  try {
    const response = await fetch(`https://api.openweathermap.org/data/2.5/weather?q=${city}&appid=${process.env.OPENWEATHER_API_KEY}&units=metric`);
    const data = await response.json();
    
    if (data.cod !== 200) {
      return `Weather data unavailable for ${city}.`;
    }
    
    return `Current weather in ${city}: ${data.weather[0].description}, Temperature: ${data.main.temp}°C, Humidity: ${data.main.humidity}%`;
  } catch (error) {
    console.error("OpenWeather search error:", error);
    return "An error occurred while fetching the weather.";
  }
}

export type DailyWeatherForecast = {
  day: number;
  date: string;
  status: "available" | "not_yet_available" | "unavailable";
  condition?: string;
  minTemperatureC?: number;
  maxTemperatureC?: number;
  peakPrecipitationChance?: number;
};

type OpenWeatherForecastEntry = {
  dt?: number;
  main?: {
    temp?: number;
    temp_min?: number;
    temp_max?: number;
  };
  weather?: Array<{ description?: string }>;
  pop?: number;
};

type OpenWeatherForecastResponse = {
  city?: { timezone?: number };
  list?: OpenWeatherForecastEntry[];
};

function getTripDates(startDate: string, duration: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !Number.isInteger(duration) || duration < 1 || duration > 31) {
    return [];
  }

  const firstDate = new Date(`${startDate}T00:00:00.000Z`);
  if (Number.isNaN(firstDate.getTime()) || firstDate.toISOString().slice(0, 10) !== startDate) {
    return [];
  }

  return Array.from({ length: duration }, (_, index) => {
    const date = new Date(firstDate);
    date.setUTCDate(date.getUTCDate() + index);
    return { day: index + 1, date: date.toISOString().slice(0, 10) };
  });
}

function unavailableForecastDays(
  days: Array<{ day: number; date: string }>,
  status: "unavailable" | "not_yet_available" = "unavailable"
): DailyWeatherForecast[] {
  return days.map(({ day, date }) => ({ day, date, status }));
}

export async function executeDailyWeatherForecast(
  destinationCoordinates: { latitude: number; longitude: number } | undefined,
  startDate: string | undefined,
  duration: number
): Promise<DailyWeatherForecast[]> {
  if (!startDate) return [];

  const tripDates = getTripDates(startDate, duration);
  if (tripDates.length === 0) return [];

  const apiKey = process.env.OPENWEATHER_API_KEY;
  if (!apiKey) {
    console.error("Missing OPENWEATHER_API_KEY; daily forecast is unavailable.");
    return unavailableForecastDays(tripDates);
  }

  if (
    !destinationCoordinates ||
    !Number.isFinite(destinationCoordinates.latitude) ||
    destinationCoordinates.latitude < -90 ||
    destinationCoordinates.latitude > 90 ||
    !Number.isFinite(destinationCoordinates.longitude) ||
    destinationCoordinates.longitude < -180 ||
    destinationCoordinates.longitude > 180
  ) {
    console.error("Destination coordinates are unavailable; daily forecast is unavailable.");
    return unavailableForecastDays(tripDates);
  }

  const url = new URL("https://api.openweathermap.org/data/2.5/forecast");
  url.search = new URLSearchParams({
    lat: String(destinationCoordinates.latitude),
    lon: String(destinationCoordinates.longitude),
    appid: apiKey,
    units: "metric"
  }).toString();

  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 8_000);

  try {
    const response = await fetch(url, { signal: abortController.signal });
    if (!response.ok) {
      console.error(`OpenWeather forecast request failed with status ${response.status}.`);
      return unavailableForecastDays(tripDates);
    }

    const data = await response.json() as OpenWeatherForecastResponse;
    const timezoneOffset = data.city?.timezone;
    if (
      !Array.isArray(data.list) ||
      typeof timezoneOffset !== "number" ||
      !Number.isFinite(timezoneOffset) ||
      data.list.length === 0
    ) {
      console.error("OpenWeather returned an invalid forecast response.");
      return unavailableForecastDays(tripDates);
    }

    const grouped = new Map<string, OpenWeatherForecastEntry[]>();
    for (const entry of data.list) {
      if (typeof entry.dt !== "number" || !Number.isFinite(entry.dt)) continue;

      const localDate = new Date((entry.dt + timezoneOffset) * 1000);
      const date = [
        localDate.getUTCFullYear(),
        String(localDate.getUTCMonth() + 1).padStart(2, "0"),
        String(localDate.getUTCDate()).padStart(2, "0")
      ].join("-");
      const entries = grouped.get(date) ?? [];
      entries.push(entry);
      grouped.set(date, entries);
    }

    const forecastDates = [...grouped.keys()].sort();
    const lastForecastDate = forecastDates.at(-1);
    return tripDates.map(({ day, date }) => {
      const entries = grouped.get(date);
      if (entries?.length) {
        const minimums: number[] = [];
        const maximums: number[] = [];
        const conditions = new Map<string, number>();
        const precipitationChances: number[] = [];

        for (const entry of entries) {
          const temperature = entry.main?.temp;
          const minimum = entry.main?.temp_min;
          const maximum = entry.main?.temp_max;
          const minimumValue =
            typeof minimum === "number" && Number.isFinite(minimum) ? minimum : temperature;
          const maximumValue =
            typeof maximum === "number" && Number.isFinite(maximum) ? maximum : temperature;
          if (typeof minimumValue === "number" && Number.isFinite(minimumValue)) {
            minimums.push(minimumValue);
          }
          if (typeof maximumValue === "number" && Number.isFinite(maximumValue)) {
            maximums.push(maximumValue);
          }

          const condition = entry.weather?.[0]?.description;
          if (condition) conditions.set(condition, (conditions.get(condition) ?? 0) + 1);
          if (
            typeof entry.pop === "number" &&
            Number.isFinite(entry.pop) &&
            entry.pop >= 0 &&
            entry.pop <= 1
          ) {
            precipitationChances.push(entry.pop);
          }
        }

        const condition = [...conditions.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        const temperatures = {
          ...(minimums.length ? { minTemperatureC: Math.round(Math.min(...minimums)) } : {}),
          ...(maximums.length ? { maxTemperatureC: Math.round(Math.max(...maximums)) } : {})
        };
        const peakPrecipitationChance = precipitationChances.length
          ? Math.round(Math.max(...precipitationChances) * 100)
          : undefined;

        return {
          day,
          date,
          status: "available" as const,
          ...(condition ? { condition } : {}),
          ...temperatures,
          ...(peakPrecipitationChance !== undefined ? { peakPrecipitationChance } : {})
        };
      }

      return {
        day,
        date,
        status: lastForecastDate && date > lastForecastDate
          ? "not_yet_available" as const
          : "unavailable" as const
      };
    });
  } catch (error) {
    console.error(
      "OpenWeather forecast request failed; continuing without daily forecasts:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return unavailableForecastDays(tripDates);
  } finally {
    clearTimeout(timeout);
  }
}