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