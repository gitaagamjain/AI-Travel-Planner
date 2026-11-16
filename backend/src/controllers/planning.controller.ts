// backend/src/controllers/planning.controller.ts
import { Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import {
  webSearchDeclaration,
  executeWebSearch,
  weatherDeclaration,
  executeWeatherCheck,
  executeDailyWeatherForecast
} from "../ai/tools.js";
import { retryTransientRequest } from "../utils/retryTransientRequest.js";
import { getStartDateError } from "../utils/startDateValidation.js";

// Initialize the Gemini client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { timeout: 60_000 }
});

export async function generateMap(req: Request, res: Response) {
  const { origin, destination, duration, budget, startDate, destinationCoordinates } = req.body;

  if (!origin || !destination) {
    return res.status(400).json({ error: "Origin and destination are required." });
  }

  if (startDate !== undefined) {
    const startDateError = getStartDateError(startDate);
    if (startDateError) return res.status(400).json({ error: startDateError });
  }

  const dailyWeatherPromise = executeDailyWeatherForecast(
    destinationCoordinates,
    typeof startDate === "string" ? startDate : undefined,
    duration
  ).catch((error: unknown) => {
    console.error(
      "Daily forecast enrichment failed; continuing itinerary generation:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return [];
  });

  // 1. Define the numerical brackets based on the user's dropdown selection
  let budgetRange = "";
  if (budget === "budget") budgetRange = "strictly under ₹5,000 INR total";
  else if (budget === "moderate") budgetRange = "between ₹5,000 and ₹20,000 INR total";
  else if (budget === "luxury") budgetRange = "between ₹20,000 and ₹50,000 INR total";

  // 2. The Finalized System Prompt
  // 2. The Finalized System Prompt
  const systemInstruction = `
    You are an elite, highly logistical AI travel planner. The user is traveling from ${origin} to ${destination} for ${duration} days on a ${budget} budget (${budgetRange}).
    
    YOUR OBJECTIVES & CONSTRAINTS:
    1. ZERO HALLUCINATION: You cannot invent places, prices, or logistics. Every recommendation must be grounded in reality.
    2. BUDGET ALIGNMENT WITH MARGINS (${budgetRange}): Target this specific price bracket. A flexible margin of 10-15% over the maximum limit is acceptable if it significantly improves the itinerary quality or safety, but you must not exceed this margin. Verify pricing using your search tool.
    3. AVOID TOURIST TRAPS: Recommend authentic, highly-rated local hidden gems.
    4. SPATIAL REALITY: Ensure activities scheduled on the same day are geographically close to each other. Provide accurate approximate latitude and longitude coordinates for every hotel and activity in ${destination}.
    
    TOOL EXECUTION RULES (CRITICAL):
    - You MUST use the 'get_weather' tool to check conditions for ${destination}.
    - BATCH YOUR SEARCHES: You MUST use the 'web_search' tool efficiently in a single query (e.g., query: "best ${budget} hotels under ${budgetRange} AND top hidden gem restaurants in ${destination}").
    
    OUTPUT FORMAT:
    You MUST output your final response STRICTLY as a pure JSON object matching this exact schema:
    {
      "message": "A 2-3 sentence overarching trip summary.",
      "weatherSummary": "Live weather details and packing/clothing tip for ${destination}.",
      "hotelSuggestions": [
        {
          "name": "Verified Hotel Name",
          "pricePerNight": "₹X,XXX/night",
          "rating": "4.X/5",
          "bookingTip": "Why this fits the ${budget} tier and area location",
          "latitude": NUMBER,
          "longitude": NUMBER
        }
      ],
      "itinerary": [
        {
          "day": NUMBER,
          "theme": "Brief title for the day (e.g., 'Old City & Culinary Trail')",
          "weatherNote": "Best time to step out based on current conditions",
          "activities": [
            {
              "time": "Morning | Afternoon | Evening",
              "title": "Specific Place/Restaurant Name",
              "description": "2 sentences explaining what to do/eat here and why it is a gem.",
              "estimatedCost": "₹X",
              "latitude": NUMBER,
              "longitude": NUMBER
            }
          ]
        }
      ]
    }
    
    Do not use markdown formatting like \`\`\`json. Return pure JSON. Generate exactly ${duration} days in the itinerary array.
  `;

  try {
    console.log(`Generating itinerary for ${origin} to ${destination} (${duration} days).`);

    const chat = ai.chats.create({
      model: "gemini-3.6-flash",
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: [webSearchDeclaration, weatherDeclaration] }],
        temperature: 0.2,
        responseMimeType: "application/json",
        maxOutputTokens: 8000,
      }
    });

    let response = await retryTransientRequest(() => chat.sendMessage({
      message: `Plan my ${duration}-day ${budget} trip from ${origin} to ${destination}.`
    }));

    // Multi-turn MCP Loop: keeps running until Gemini finishes all tool calls
    let loopCount = 0;
    while (response.functionCalls && response.functionCalls.length > 0 && loopCount < 4) {
      loopCount++;
      console.log(`Round ${loopCount}: Executing ${response.functionCalls.length} tool call(s)...`);
      
      const toolResponses = await Promise.all(
        response.functionCalls.map(async (call) => {
          console.log(`Starting itinerary tool: ${call.name}`);
          let toolResult = "";
          
          if (call.name === "web_search") {
            const args = call.args as { query: string };
            toolResult = await executeWebSearch(args.query);
          } else if (call.name === "get_weather") {
            const args = call.args as { city: string };
            toolResult = await executeWeatherCheck(args.city);
          }

          console.log(`Finished itinerary tool: ${call.name}`);
          return {
            functionResponse: {
              name: call.name,
              response: { result: toolResult }
            }
          };
        })
      );

      console.log("Sending tool results to Gemini...");
      response = await retryTransientRequest(() =>
        chat.sendMessage({ message: toolResponses })
      );
    }
    
    console.log("Gemini finished generating the final response.");

    const textOutput = response.text || "{}";
    const cleanJson = textOutput.replace(/^```json\s*/, "").replace(/\s*```$/, "");
    
    const finalPayload = JSON.parse(cleanJson);
    console.log(`Successfully parsed JSON! Days generated: ${finalPayload.itinerary?.length || 0}`);

    const dailyWeather = await dailyWeatherPromise;
    return res.json({ ...finalPayload, dailyWeather });

  } catch (error) {
    console.error("LLM Generation Error:", error);
    return res.status(500).json({ 
      error: "Failed to generate itinerary.",
      details: error instanceof Error ? error.message : "Unknown error" 
    });
  }
}