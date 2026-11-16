// OpenAPI specification for the backend API.
//
// We define the paths explicitly instead of relying on JSDoc route scanning.
// The previous version used `apis: []`, which produced a valid Swagger page
// but with zero operations. Keeping the specification here also makes the
// API contract easy for the frontend and AI teammates to understand.
export const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "AI Travel Planner API",
    version: "1.0.0",
    description: `REST API for the AI Travel Planner. Use this page to try the backend; Swagger describes the Express routes but does not create them.

## Quick start
1. Register with POST /auth/register or sign in with POST /auth/login.
2. Click Authorize and enter the returned JWT to use protected endpoints.
3. POST /trips saves a user's trip details. GET /trips lists that user's saved trips.
4. POST /planning/generate-map returns AI suggestions only; it does not save them.
5. To persist a full itinerary, adapt the AI response to the ItineraryDraft schema and POST it to /trips/{id}/itinerary.

## Database
The local database is SQLite, accessed through Prisma. Its URL is DATABASE_URL (the default local file is backend/prisma/dev.db). User stores account identity and a password hash; Trip, TripDestination, and TripPreference store trip details; Itinerary, ItineraryDay, Activity, and Place support separately persisted itineraries.

The current web planner saves trip inputs for signed-in users. The AI-generated day-by-day suggestions remain in the browser session unless submitted to the itinerary persistence endpoint.`
  },
  servers: [{ url: "http://localhost:4000/api/v1" }],
  tags: [
    { name: "Authentication", description: "Register and sign in. Passwords are stored as hashes; protected operations require a JWT." },
    { name: "Trips", description: "Create and manage the signed-in user's persistent trip records." },
    { name: "Places", description: "Authenticated place search/details API; separate from the current map screen's direct geocoding." },
    { name: "Routes", description: "Authenticated directions API; the current map screen draws its overview route directly." },
    { name: "Itineraries", description: "Persist and validate full itinerary drafts independently of AI suggestion generation." },
    { name: "Planning", description: "Generate AI suggestions. Generation does not persist trip or itinerary data." }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" }
    },
    schemas: {
      AuthUser: {
        type: "object",
        properties: {
          id: { type: "string" },
          email: { type: "string", format: "email" },
          name: { type: "string" },
          homeLocation: { type: "string", nullable: true },
          currency: { type: "string", example: "INR" }
        }
      },
      AuthResponse: {
        type: "object",
        properties: {
          user: { $ref: "#/components/schemas/AuthUser" },
          token: { type: "string" }
        }
      },
      TripRecord: {
        type: "object",
        description: "Persisted trip row with its destinations.",
        properties: {
          id: { type: "string" },
          title: { type: "string", example: "Delhi to Jaipur" },
          origin: { type: "string", nullable: true, example: "Delhi" },
          startDate: { type: "string", format: "date-time" },
          endDate: { type: "string", format: "date-time" },
          travelerCount: { type: "integer", example: 1 },
          budget: { type: "number", example: 20000 },
          currency: { type: "string", example: "INR" },
          status: { type: "string", example: "DRAFT" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          destinations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string", example: "Jaipur" },
                lat: { type: "number", nullable: true },
                lng: { type: "number", nullable: true },
                orderIndex: { type: "integer" }
              }
            }
          }
        }
      },
      TripResponse: {
        type: "object",
        properties: { trip: { $ref: "#/components/schemas/TripRecord" } }
      },
      TripListResponse: {
        type: "object",
        properties: {
          trips: {
            type: "array",
            items: { $ref: "#/components/schemas/TripRecord" }
          }
        }
      },
      Error: {
        type: "object",
        properties: { error: { type: "string" } }
      },
      DestinationInput: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", example: "Delhi" },
          lat: { type: "number", format: "double" },
          lng: { type: "number", format: "double" }
        }
      },
      PreferencesInput: {
        type: "object",
        properties: {
          interests: { type: "array", items: { type: "string" }, example: ["history", "food"] },
          dietary: { type: "array", items: { type: "string" }, example: ["vegetarian"] },
          pace: { type: "string", example: "balanced" },
          hotelType: { type: "string", example: "3-star" },
          transport: { type: "string", example: "metro" },
          freeText: { type: "string", example: "Prefer places close to each other." }
        }
      },
      TripCreate: {
        type: "object",
        required: ["title", "destinations", "startDate", "endDate", "travelerCount", "budget"],
        properties: {
          title: { type: "string", example: "Delhi Weekend" },
          origin: { type: "string", example: "New Delhi" },
          destinations: { type: "array", minItems: 1, items: { $ref: "#/components/schemas/DestinationInput" } },
          startDate: { type: "string", format: "date-time" },
          endDate: { type: "string", format: "date-time" },
          travelerCount: { type: "integer", minimum: 1, example: 2 },
          budget: { type: "number", exclusiveMinimum: 0, example: 20000 },
          currency: { type: "string", minLength: 3, maxLength: 3, example: "INR" },
          preferences: { $ref: "#/components/schemas/PreferencesInput" }
        }
      },
      TripUpdate: {
        type: "object",
        description: "Any supplied fields are updated; omitted fields stay unchanged.",
        properties: {
          title: { type: "string", minLength: 2, maxLength: 150 },
          origin: { type: "string", maxLength: 150 },
          startDate: { type: "string", format: "date-time" },
          endDate: { type: "string", format: "date-time" },
          travelerCount: { type: "integer", minimum: 1, maximum: 100 },
          budget: { type: "number", exclusiveMinimum: 0 },
          currency: { type: "string", minLength: 3, maxLength: 3 }
        }
      },
      RoutePoint: {
        type: "object",
        required: ["lat", "lng"],
        properties: {
          lat: { type: "number", format: "double", example: 28.6139 },
          lng: { type: "number", format: "double", example: 77.2090 }
        }
      },
      RouteRequest: {
        type: "object",
        required: ["origin", "destination"],
        properties: {
          origin: { $ref: "#/components/schemas/RoutePoint" },
          destination: { $ref: "#/components/schemas/RoutePoint" }
        }
      },
      GenerateMapInput: {
        type: "object",
        required: ["origin", "destination"],
        properties: {
          origin: { type: "string", example: "Delhi" },
          destination: { type: "string", example: "Jaipur" },
          duration: { type: "integer", minimum: 1, example: 3 },
          startDate: {
            type: "string",
            format: "date",
            description: "First trip day, used to return date-specific forecast data.",
            example: "2026-07-14"
          },
          destinationCoordinates: {
            type: "object",
            description: "Destination coordinates used for the weather forecast.",
            required: ["latitude", "longitude"],
            properties: {
              latitude: { type: "number", format: "double", example: 26.9124 },
              longitude: { type: "number", format: "double", example: 75.7873 }
            }
          },
          budget: {
            type: "string",
            description: "Budget tier used by the current frontend: budget, moderate, or luxury.",
            example: "moderate"
          }
        },
        example: {
          origin: "Delhi",
          destination: "Jaipur",
          duration: 3,
          budget: "moderate",
          startDate: "2026-07-14",
          destinationCoordinates: { latitude: 26.9124, longitude: 75.7873 }
        }
      },
      GeneratedMapResponse: {
        type: "object",
        description: "AI suggestions and optional date-specific forecast data returned to the frontend; this response is not persisted.",
        properties: {
          message: { type: "string" },
          weatherSummary: { type: "string" },
          dailyWeather: {
            type: "array",
            description: "One forecast status per trip day. OpenWeather provides only a rolling five-day forecast; dates beyond that range are marked not_yet_available.",
            items: {
              type: "object",
              required: ["day", "date", "status"],
              properties: {
                day: { type: "integer", minimum: 1 },
                date: { type: "string", format: "date" },
                status: {
                  type: "string",
                  enum: ["available", "not_yet_available", "unavailable"]
                },
                condition: { type: "string" },
                minTemperatureC: { type: "number", description: "Minimum forecast temperature in Celsius." },
                maxTemperatureC: { type: "number", description: "Maximum forecast temperature in Celsius." },
                peakPrecipitationChance: {
                  type: "integer",
                  minimum: 0,
                  maximum: 100,
                  description: "Highest precipitation probability among the day's forecast intervals."
                }
              }
            }
          },
          hotelSuggestions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                pricePerNight: { type: "string" },
                rating: { type: "string" },
                bookingTip: { type: "string" },
                latitude: { type: "number" },
                longitude: { type: "number" }
              }
            }
          },
          itinerary: {
            type: "array",
            items: {
              type: "object",
              properties: {
                day: { type: "integer" },
                theme: { type: "string" },
                weatherNote: { type: "string" },
                activities: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      time: { type: "string", example: "Morning" },
                      title: { type: "string" },
                      description: { type: "string" },
                      estimatedCost: { type: "string", example: "₹500" },
                      latitude: { type: "number" },
                      longitude: { type: "number" }
                    }
                  }
                }
              }
            }
          }
        }
      },
      ActivityDraft: {
        type: "object",
        required: ["name", "startTime", "endTime"],
        properties: {
          name: { type: "string", example: "Qutub Minar" },
          placeId: { type: "string", nullable: true },
          category: { type: "string", example: "sightseeing" },
          startTime: { type: "string", format: "date-time" },
          endTime: { type: "string", format: "date-time" },
          estimatedCost: { type: "number", minimum: 0, example: 500 },
          notes: { type: "string" },
          orderIndex: { type: "integer", minimum: 0 },
          lat: { type: "number", format: "double" },
          lng: { type: "number", format: "double" },
          openingHours: { type: "string", example: "09:00-18:00" }
        }
      },
      ItineraryDayDraft: {
        type: "object",
        required: ["dayNumber", "date", "activities"],
        properties: {
          dayNumber: { type: "integer", minimum: 1, example: 1 },
          date: { type: "string", format: "date-time" },
          summary: { type: "string" },
          activities: { type: "array", items: { $ref: "#/components/schemas/ActivityDraft" } }
        }
      },
      ItineraryDraft: {
        type: "object",
        required: ["days"],
        properties: {
          days: { type: "array", items: { $ref: "#/components/schemas/ItineraryDayDraft" } }
        }
      },
      ValidationResult: {
        type: "object",
        properties: {
          valid: { type: "boolean" },
          errors: { type: "array", items: { $ref: "#/components/schemas/ValidationIssue" } },
          warnings: { type: "array", items: { $ref: "#/components/schemas/ValidationIssue" } },
          summary: {
            type: "object",
            properties: {
              totalCost: { type: "number" },
              budget: { type: "number" },
              remainingBudget: { type: "number" },
              days: { type: "integer" },
              errorCount: { type: "integer" },
              warningCount: { type: "integer" }
            }
          }
        }
      },
      ValidationIssue: {
        type: "object",
        properties: {
          type: { type: "string" },
          dayNumber: { type: "integer" },
          activity: { type: "string" },
          message: { type: "string" },
          severity: { type: "string", enum: ["error", "warning"] }
        }
      }
    }
  },
  paths: {
    "/auth/register": {
      post: {
        tags: ["Authentication"],
        summary: "Create an account",
        description: "Creates a User record. The backend stores a password hash, never the submitted password.",
        operationId: "registerUser",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password", "name"],
                properties: {
                  email: { type: "string", format: "email", example: "traveler@example.com" },
                  password: { type: "string", minLength: 8, example: "secure-password" },
                  name: { type: "string", minLength: 2, example: "Aagam" }
                }
              }
            }
          }
        },
        responses: {
          "201": {
            description: "Account created; use the returned token with Authorize.",
            content: { "application/json": { schema: { $ref: "#/components/schemas/AuthResponse" } } }
          },
          "400": { description: "Invalid registration input", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "409": { description: "Email already registered", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
        }
      }
    },
    "/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Sign in",
        description: "Checks the password and returns a JWT. No password or password hash is returned.",
        operationId: "loginUser",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email", example: "traveler@example.com" },
                  password: { type: "string", example: "secure-password" }
                }
              }
            }
          }
        },
        responses: {
          "200": { description: "Authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/AuthResponse" } } } },
          "400": { description: "Invalid login input", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "401": { description: "Invalid credentials", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
        }
      }
    },
    "/auth/me": {
      get: {
        tags: ["Authentication"],
        summary: "Get the signed-in user",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Current user profile (password fields are excluded)." },
          "401": { description: "Authentication required" }
        }
      }
    },
    "/trips": {
      post: {
        tags: ["Trips"],
        summary: "Save trip details",
        description: "Creates a Trip and its destinations in SQLite for the authenticated user. This saves trip inputs, not AI-generated itinerary suggestions.",
        operationId: "createTrip",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/TripCreate" }
            }
          }
        },
        responses: {
          "201": { description: "Trip saved", content: { "application/json": { schema: { $ref: "#/components/schemas/TripResponse" } } } },
          "400": { description: "Invalid trip input or dates", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "401": { description: "Authentication required" }
        }
      },
      get: {
        tags: ["Trips"],
        summary: "List saved trips",
        description: "Returns only trips owned by the authenticated user.",
        operationId: "listTrips",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Saved trips", content: { "application/json": { schema: { $ref: "#/components/schemas/TripListResponse" } } } },
          "401": { description: "Authentication required" }
        }
      }
    },
    "/trips/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
      get: { tags: ["Trips"], summary: "Get a trip", security: [{ bearerAuth: [] }], responses: { "200": { description: "Trip details" }, "404": { description: "Trip not found" } } },
      patch: { tags: ["Trips"], summary: "Update a trip", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/TripUpdate" } } } }, responses: { "200": { description: "Trip updated" }, "404": { description: "Trip not found" } } },
      delete: { tags: ["Trips"], summary: "Delete a trip", security: [{ bearerAuth: [] }], responses: { "204": { description: "Trip deleted" }, "404": { description: "Trip not found" } } }
    },
    "/trips/{id}/preferences": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
      get: { tags: ["Trips"], summary: "Get trip preferences", security: [{ bearerAuth: [] }], responses: { "200": { description: "Preferences" } } },
      put: { tags: ["Trips"], summary: "Create or update trip preferences", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/PreferencesInput" } } } }, responses: { "200": { description: "Preferences updated" } } }
    },
    "/places/search": {
      get: { tags: ["Places"], summary: "Search places", security: [{ bearerAuth: [] }], parameters: [
        { name: "query", in: "query", required: true, schema: { type: "string" }, example: "museum" },
        { name: "lat", in: "query", schema: { type: "number" } },
        { name: "lng", in: "query", schema: { type: "number" } },
        { name: "radius", in: "query", schema: { type: "number", default: 5000 } }
      ], responses: { "200": { description: "Normalized place results" } } }
    },
    "/places/{placeId}": {
      get: { tags: ["Places"], summary: "Get place details", security: [{ bearerAuth: [] }], parameters: [{ name: "placeId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Place details" }, "404": { description: "Place not found" } } }
    },
    "/routes/directions": {
      post: { tags: ["Routes"], summary: "Get route directions", description: "Available as a backend directions API. The current map screen requests its overview road route directly from OSRM instead.", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/RouteRequest" } } } }, responses: { "200": { description: "Route result" } } }
    },
    "/trips/{id}/itinerary": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
      post: {
        tags: ["Itineraries"],
        summary: "Validate and save an itinerary",
        description: "Stores the draft only if deterministic date, time, and budget validation succeeds. This endpoint is separate from POST /planning/generate-map.",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ItineraryDraft" }
            }
          }
        },
        responses: {
          "201": {
            description: "Itinerary saved and trip marked ready.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    itinerary: { type: "object" },
                    validation: { $ref: "#/components/schemas/ValidationResult" }
                  }
                }
              }
            }
          },
          "401": { description: "Authentication required" },
          "404": { description: "Trip not found or not owned by the user" },
          "400": { description: "Malformed itinerary draft" },
          "422": {
            description: "Draft failed deterministic validation; no itinerary was saved.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    error: { type: "string" },
                    validation: { $ref: "#/components/schemas/ValidationResult" }
                  }
                }
              }
            }
          }
        }
      },
      get: {
        tags: ["Itineraries"],
        summary: "Get the latest saved itinerary",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Latest saved itinerary, or null if none exists." } }
      }
    },
    "/itineraries/{id}/validate": {
      post: { tags: ["Itineraries"], summary: "Revalidate a stored itinerary", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Validation result" }, "404": { description: "Itinerary not found" } } }
    },
    "/activities/{id}": {
      patch: { tags: ["Itineraries"], summary: "Edit an itinerary activity", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { name: { type: "string" }, startTime: { type: "string", format: "date-time" }, endTime: { type: "string", format: "date-time" }, estimatedCost: { type: "number" }, notes: { type: "string" }, orderIndex: { type: "integer" } } } } } }, responses: { "200": { description: "Activity updated" }, "404": { description: "Activity not found" } } },
      delete: { tags: ["Itineraries"], summary: "Delete an itinerary activity", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "204": { description: "Activity deleted" }, "404": { description: "Activity not found" } } }
    },
    "/planning/generate-map": {
      post: {
        tags: ["Planning"],
        summary: "Generate AI trip suggestions",
        description: "Used by the current map screen. Returns AI-generated hotels, weather, and day plans. This endpoint is public and does not write to the database; use POST /trips to save trip details. Its response is not an ItineraryDraft and must be adapted before itinerary persistence.",
        operationId: "generateMap",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/GenerateMapInput" }
            }
          }
        },
        responses: {
          "200": {
            description: "Generated itinerary suggestions",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GeneratedMapResponse" }
              }
            }
          },
          "400": { description: "Origin and destination are required" },
          "500": { description: "Itinerary generation failed" }
        }
      }
    }
  }
} as const;
