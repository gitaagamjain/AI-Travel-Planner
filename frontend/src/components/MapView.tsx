import React, { useEffect, useRef, useState } from "react";
import { MapRenderer } from "../MapRenderer";
import { SceneDeserializer } from "../SceneDeserializer";

type Coordinates = { latitude: number; longitude: number };

interface Activity {
  time: string;
  title: string;
  description: string;
  estimatedCost: string;
  latitude: number;
  longitude: number;
}

interface DayPlan {
  day: number;
  theme: string;
  activities: Activity[];
}

type DailyWeather = {
  day: number;
  date: string;
  status: "available" | "not_yet_available" | "unavailable";
  condition?: string;
  minTemperatureC?: number;
  maxTemperatureC?: number;
  peakPrecipitationChance?: number;
};

interface HotelSuggestion {
  name: string;
  pricePerNight: string;
  rating: string;
  bookingTip: string;
  latitude?: number;
  longitude?: number;
}

type PlanInput = {
  origin: string;
  destination: string;
  duration: number;
  budget: "budget" | "moderate" | "luxury";
  startDate: string;
};

type MapViewProps = {
  onTripSaved?: (input: PlanInput) => Promise<void>;
};

const MAX_DRIVING_HOURS_PER_TRIP_DAY = 8;
const MAX_TRIP_DAYS = 10;

function gmtDateInputValue() {
  return new Date().toISOString().slice(0, 10);
}

function getTripDayDate(startDate: string, day: number): string {
  const date = new Date(`${startDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return startDate;
  date.setUTCDate(date.getUTCDate() + day - 1);
  return date.toISOString().slice(0, 10);
}

function formatForecastDate(date: string): string {
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsedDate.getTime())) return date;
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  }).format(parsedDate);
}

function isDailyWeather(value: unknown): value is DailyWeather {
  if (typeof value !== "object" || value === null) return false;
  const forecast = value as Record<string, unknown>;
  return (
    Number.isInteger(forecast.day) &&
    typeof forecast.date === "string" &&
    (
      forecast.status === "available" ||
      forecast.status === "not_yet_available" ||
      forecast.status === "unavailable"
    )
  );
}

async function geocodeCity(city: string): Promise<Coordinates & { name: string }> {
  const params = new URLSearchParams({ q: city, format: "jsonv2", limit: "1" });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
  if (!response.ok) throw new Error(`Could not find ${city}.`);

  const results = await response.json() as Array<{ lat: string; lon: string; display_name: string }>;
  const result = results[0];
  if (!result) throw new Error(`Could not find ${city}.`);

  return {
    latitude: Number(result.lat),
    longitude: Number(result.lon),
    name: result.display_name.split(",")[0] ?? city
  };
}

async function buildRoadScene(startCity: string, endCity: string) {
  const [start, end] = await Promise.all([geocodeCity(startCity), geocodeCity(endCity)]);
  const routeParams = `${start.longitude},${start.latitude};${end.longitude},${end.latitude}`;
  const routeResponse = await fetch(`https://router.project-osrm.org/route/v1/driving/${routeParams}?overview=full&geometries=geojson`);
  if (!routeResponse.ok) throw new Error("The road routing service is unavailable.");

  const routeData = await routeResponse.json() as {
    code: string;
    routes?: Array<{
      geometry: { coordinates: Array<[number, number]> };
      duration: number;
    }>;
  };
  const route = routeData.routes?.[0];
  if (routeData.code !== "Ok" || !route) {
    throw new Error(
      "No drivable road route was found. This planner supports road trips only; increasing the duration will not make this route available."
    );
  }
  if (!Number.isFinite(route.duration) || route.duration < 0) {
    throw new Error("Could not estimate driving time for this route.");
  }

  return {
    scene: {
      objects: [
        {
          type: "path",
          id: "road-route",
          geometry: { points: route.geometry.coordinates.map(([longitude, latitude]) => ({ latitude, longitude })) },
          style: { color: "#b35e3d", width: 5, opacity: 0.9 }
        },
        ...[
          { id: "start", place: start, color: "#1f5743" },
          { id: "end", place: end, color: "#b35e3d" }
        ].flatMap(({ id, place, color }) => [
          {
            type: "marker", id, geometry: place, metadata: { name: place.name },
            style: { color, options: { size: 0.65 } }
          },
          {
            type: "label", id: `${id}-label`, text: place.name, geometry: place,
            style: { color: "#17221f", options: { fontSize: 13, fontWeight: "bold", backgroundColor: "#fffdf8" } }
          }
        ])
      ]
    },
    durationSeconds: route.duration,
    destinationCoordinates: {
      latitude: end.latitude,
      longitude: end.longitude
    }
  };
}

function buildDayScene(dayData: DayPlan, hotels: HotelSuggestion[]) {
  const validActivities = (dayData.activities || []).filter(
    (act) => typeof act.latitude === "number" && typeof act.longitude === "number"
  );

  const objects: any[] = [];

  // Plot numbered markers & labels for each activity on the active day
  validActivities.forEach((act, idx) => {
    const coords = { latitude: act.latitude, longitude: act.longitude };
    objects.push(
      {
        type: "marker",
        id: `day-${dayData.day}-act-${idx}`,
        geometry: coords,
        metadata: { name: `${idx + 1}. ${act.title}` },
        style: { color: "#b35e3d", options: { size: 0.65 } }
      },
      {
        type: "label",
        id: `day-${dayData.day}-label-${idx}`,
        text: `${idx + 1}. ${act.title} (${act.time})`,
        geometry: coords,
        style: { color: "#17221f", options: { fontSize: 12, fontWeight: "bold", backgroundColor: "#fffdf8" } }
      }
    );
  });

  // Plot recommended hotels in blue/teal so the user sees where to stay relative to activities
  hotels.forEach((hotel, idx) => {
    if (typeof hotel.latitude === "number" && typeof hotel.longitude === "number") {
      const coords = { latitude: hotel.latitude, longitude: hotel.longitude };
      objects.push(
        {
          type: "marker",
          id: `hotel-${idx}`,
          geometry: coords,
          metadata: { name: `Hotel: ${hotel.name}` },
          style: { color: "#2b6cb0", options: { size: 0.6 } }
        },
        {
          type: "label",
          id: `hotel-label-${idx}`,
          text: `Stay: ${hotel.name}`,
          geometry: coords,
          style: { color: "#2b6cb0", options: { fontSize: 11, fontWeight: "bold", backgroundColor: "#ebf8ff" } }
        }
      );
    }
  });

  return { objects };
}

export function MapView({ onTripSaved }: MapViewProps) {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<MapRenderer | null>(null);

  const [startCity, setStartCity] = useState("");
  const [endCity, setEndCity] = useState("");
  const [duration, setDuration] = useState("2");
  const [budget, setBudget] = useState<PlanInput["budget"]>("moderate");
  const [startDate, setStartDate] = useState(gmtDateInputValue);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const tripSaveRequestId = useRef(0);
  const [dailyWeather, setDailyWeather] = useState<DailyWeather[]>([]);
  const [hotels, setHotels] = useState<HotelSuggestion[]>([]);
  const [itinerary, setItinerary] = useState<DayPlan[]>([]);
  
  // 0 = Overview Highway Route, 1..N = Specific Day Map
  const [activeDay, setActiveDay] = useState<number>(1);
  const [baseRoadScene, setBaseRoadScene] = useState<any | null>(null);

  useEffect(() => {
    if (!mapContainer.current) return;
    const renderer = new MapRenderer(mapContainer.current);
    rendererRef.current = renderer;
    return () => {
      rendererRef.current = null;
      renderer.destroy();
    };
  }, []);

  // Sync Map whenever activeDay, itinerary, or baseRoadScene updates
  useEffect(() => {
    if (!rendererRef.current) return;
    const deserializer = new SceneDeserializer();

    if (activeDay === 0 && baseRoadScene) {
      rendererRef.current.render(deserializer.deserialize(baseRoadScene));
      return;
    }

    const currentDayPlan = itinerary.find((d) => d.day === activeDay);
    if (currentDayPlan) {
      const dayScene = buildDayScene(currentDayPlan, hotels);
      if (dayScene.objects.length > 0) {
        rendererRef.current.render(deserializer.deserialize(dayScene));
      } else if (baseRoadScene) {
        rendererRef.current.render(deserializer.deserialize(baseRoadScene));
      }
    }
  }, [activeDay, itinerary, hotels, baseRoadScene]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startCity.trim() || !endCity.trim() || loading) return;

    const durationDays = Number.parseInt(duration, 10);
    if (!Number.isInteger(durationDays) || durationDays < 1) {
      setMessage("Enter a trip duration of at least one day.");
      return;
    }

    const parsedStartDate = new Date(`${startDate}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      Number.isNaN(parsedStartDate.getTime()) ||
      parsedStartDate.toISOString().slice(0, 10) !== startDate
    ) {
      setMessage("Choose a valid trip start date.");
      return;
    }
    if (startDate < gmtDateInputValue()) {
      setMessage("Past trip start dates are not allowed. Choose today or a future date (GMT).");
      return;
    }

    setLoading(true);
    setMessage("Checking the road route and estimating travel time...");
    setSaveNotice("");
    const saveRequestId = ++tripSaveRequestId.current;
    setDailyWeather([]);
    setHotels([]);
    setItinerary([]);

    try {
      // 1. Draw base highway route immediately
      const roadRoute = await buildRoadScene(startCity.trim(), endCity.trim());
      setBaseRoadScene(roadRoute.scene);
      setActiveDay(0);

      const estimatedDrivingHours = roadRoute.durationSeconds / 3600;
      const minimumDays = Math.max(
        1,
        Math.ceil(estimatedDrivingHours / MAX_DRIVING_HOURS_PER_TRIP_DAY)
      );

      if (durationDays < minimumDays) {
        const recommendation =
          minimumDays > MAX_TRIP_DAYS
            ? `It would need at least ${minimumDays} days, which exceeds the planner's ${MAX_TRIP_DAYS}-day limit. Choose a closer destination.`
            : `Plan at least ${minimumDays} day${minimumDays === 1 ? "" : "s"}. Increase the trip duration to continue.`;
        setMessage(
          `This road trip is estimated at ${estimatedDrivingHours.toFixed(1)} hours one way. ` +
          `At up to ${MAX_DRIVING_HOURS_PER_TRIP_DAY} driving hours per trip day, ${recommendation}`
        );
        return;
      }

      setMessage("Consulting the AI travel planner...");

      // Fetch AI Itinerary from Backend (Port 4000)
      const backendResponse = await fetch("http://localhost:4000/api/v1/planning/generate-map", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: startCity.trim(),
          destination: endCity.trim(),
          duration: durationDays,
          budget,
          startDate,
          destinationCoordinates: roadRoute.destinationCoordinates
        }),
      });

      if (!backendResponse.ok) {
        throw new Error(`Server responded with ${backendResponse.status}`);
      }

      const aiData = await backendResponse.json();

      if (aiData.message) setMessage(aiData.message);
      if (Array.isArray(aiData.dailyWeather)) {
        setDailyWeather(aiData.dailyWeather.filter(isDailyWeather));
      }
      if (Array.isArray(aiData.hotelSuggestions)) setHotels(aiData.hotelSuggestions);

      if (Array.isArray(aiData.itinerary) && aiData.itinerary.length > 0) {
        setItinerary(aiData.itinerary);
        setActiveDay(1); // Automatically switch map & sidebar to Day 1
      }

      if (onTripSaved) {
        setSaveNotice("Saving trip details...");
        void onTripSaved({
          origin: startCity.trim(),
          destination: endCity.trim(),
          duration: durationDays,
          budget,
          startDate
        })
          .then(() => {
            if (tripSaveRequestId.current === saveRequestId) {
              setSaveNotice("Trip details saved to your account.");
            }
          })
          .catch((error: unknown) => {
            if (tripSaveRequestId.current === saveRequestId) {
              setSaveNotice(
                error instanceof Error
                  ? `Itinerary generated, but trip details were not saved: ${error.message}`
                  : "Itinerary generated, but trip details were not saved."
              );
            }
          });
      } else {
        setSaveNotice("Generated for this session. Sign in to save trip details.");
      }
    } catch (error) {
      console.error("Error:", error);
      setMessage(error instanceof Error ? error.message : "An error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const currentDayData = itinerary.find((d) => d.day === activeDay);
  const currentDayWeather = currentDayData
    ? dailyWeather.find((weather) => weather.day === currentDayData.day)
    : undefined;
  const currentDayWeatherDate = currentDayData
    ? currentDayWeather?.date ?? getTripDayDate(startDate, currentDayData.day)
    : undefined;

  return (
    <section className="map-view">
      {/* LEFT SIDEBAR: Controls, Weather, Hotels & Day-by-Day Itinerary */}
      <div className="planner-sidebar">
        
        <form className="planner-form" onSubmit={handleSubmit}>
          <div className="planner-section-heading">
            <p className="eyebrow">YOUR NEXT ADVENTURE</p>
            <h2>Plan your trip</h2>
          </div>

          <div className="city-fields">
            <input className="planner-input" type="text" value={startCity} onChange={(e) => setStartCity(e.target.value)} placeholder="Origin (e.g., Delhi)" disabled={loading} aria-label="Origin" />
            <input className="planner-input" type="text" value={endCity} onChange={(e) => setEndCity(e.target.value)} placeholder="Destination (e.g., Jaipur)" disabled={loading} aria-label="Destination" />
          </div>

          <div className="planner-options">
            <label className="form-field">
              Days
              <input className="planner-input" type="number" value={duration} onChange={(e) => setDuration(e.target.value)} min="1" max={MAX_TRIP_DAYS} disabled={loading} />
            </label>
            <label className="form-field budget-field">
              Budget Tier
              <select
                className="planner-input"
                value={budget}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "budget" || value === "moderate" || value === "luxury") {
                    setBudget(value);
                  }
                }}
                disabled={loading}
              >
                <option value="budget">Budget</option>
                <option value="moderate">Moderate</option>
                <option value="luxury">Luxury</option>
              </select>
            </label>
          </div>

          <label className="form-field">
            Trip start date
            <input
              className="planner-input"
              type="date"
              value={startDate}
              min={gmtDateInputValue()}
              onChange={(e) => setStartDate(e.target.value)}
              disabled={loading}
            />
          </label>

          <button className="planner-submit" type="submit" disabled={loading || !startCity.trim() || !endCity.trim()}>
            {loading ? "Planning your trip..." : "Plan My Trip"}
          </button>
        </form>
        {saveNotice && <p className="save-notice" role="status">{saveNotice}</p>}

        {/* Trip Overview & Live Weather Card */}
        {message && (
          <div className="overview-card">
            <p className="trip-message">{message}</p>
          </div>
        )}

        {/* Hotel Recommendations Section */}
        {hotels.length > 0 && (
          <div className="hotels-card">
            <h3 className="sidebar-section-title">Recommended Stays <span>({budget})</span></h3>
            <div className="hotel-list">
              {hotels.map((hotel, idx) => (
                <div className="hotel-card" key={idx}>
                  <div className="hotel-card-heading">
                    <strong>{hotel.name}</strong>
                    <span>{hotel.pricePerNight}</span>
                  </div>
                  <div className="hotel-card-details">
                    Rating: {hotel.rating} • {hotel.bookingTip}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Day-by-Day Navigation & Activities */}
        {itinerary.length > 0 && (
          <div className="itinerary-section">
            
            {/* Day Toggle Strip + Prev/Next Buttons */}
            <div className="day-tabs">
              <button
                type="button"
                className={`day-tab ${activeDay === 0 ? "active" : ""}`}
                onClick={() => setActiveDay(0)}
              >
                Full Route
              </button>

              {itinerary.map((d) => (
                <button
                  key={d.day}
                  type="button"
                  className={`day-tab ${activeDay === d.day ? "active" : ""}`}
                  onClick={() => setActiveDay(d.day)}
                >
                  Day {d.day}
                </button>
              ))}
            </div>

            {/* Back / Next Day Quick Controls */}
            {activeDay > 0 && (
              <div className="day-pager">
                <button
                  className="day-step"
                  type="button"
                  disabled={activeDay <= 1}
                  onClick={() => setActiveDay((prev) => Math.max(1, prev - 1))}
                >
                  ← Prev Day
                </button>
                <span>
                  Showing Day {activeDay} of {itinerary.length} on Map
                </span>
                <button
                  className="day-step"
                  type="button"
                  disabled={activeDay >= itinerary.length}
                  onClick={() => setActiveDay((prev) => Math.min(itinerary.length, prev + 1))}
                >
                  Next Day →
                </button>
              </div>
            )}

            {/* Active Day Card List */}
            {currentDayData ? (
              <div className="day-card">
                <h3 className="day-title">
                  Day {currentDayData.day}: {currentDayData.theme}
                </h3>
                {currentDayWeatherDate && (
                  <section className="daily-weather-card" aria-label={`Forecast for ${currentDayWeatherDate}`}>
                    <div className="daily-weather-heading">
                      <strong>Weather forecast</strong>
                      <time dateTime={currentDayWeatherDate}>{formatForecastDate(currentDayWeatherDate)}</time>
                    </div>
                    {currentDayWeather?.status === "available" ? (
                      <div className="daily-weather-details">
                        <strong>{currentDayWeather.condition ?? "Forecast available"}</strong>
                        {typeof currentDayWeather.minTemperatureC === "number" &&
                          typeof currentDayWeather.maxTemperatureC === "number" && (
                            <span>
                              {currentDayWeather.minTemperatureC}°C – {currentDayWeather.maxTemperatureC}°C
                            </span>
                          )}
                        {typeof currentDayWeather.peakPrecipitationChance === "number" && (
                          <span>
                            Peak 3-hour precipitation chance: {currentDayWeather.peakPrecipitationChance}%
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="daily-weather-unavailable">
                        {currentDayWeather?.status === "not_yet_available"
                          ? "A forecast for this date is not available yet."
                          : "The forecast for this date is currently unavailable."}
                      </p>
                    )}
                  </section>
                )}

                <div className="activity-list">
                  {currentDayData.activities.map((act, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="activity-card"
                      disabled={!Number.isFinite(act.latitude) || !Number.isFinite(act.longitude)}
                      aria-label={`Focus map on ${act.title}`}
                      onClick={() => rendererRef.current?.focusPoint(act.latitude, act.longitude)}
                    >
                      <div className="activity-card-heading">
                        <strong>{idx + 1}. {act.title}</strong>
                        <span className="activity-time">{act.time}</span>
                      </div>
                      <p className="activity-description">{act.description}</p>
                      <div className="activity-cost">
                        Est. Cost: {act.estimatedCost}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="route-overview-note">
                Viewing full intercity highway route. Select <strong>Day 1</strong> above to zoom into daily activity markers.
              </div>
            )}
          </div>
        )}
      </div>

      {/* RIGHT PANEL: Interactive Map */}
      <div ref={mapContainer} className="map-container" />
    </section>
  );
}