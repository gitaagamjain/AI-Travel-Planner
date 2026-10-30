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
  weatherNote?: string;
  activities: Activity[];
}

interface HotelSuggestion {
  name: string;
  pricePerNight: string;
  rating: string;
  bookingTip: string;
  latitude?: number;
  longitude?: number;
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

  const routeData = await routeResponse.json() as { code: string; routes?: Array<{ geometry: { coordinates: Array<[number, number]> } }> };
  const route = routeData.routes?.[0];
  if (routeData.code !== "Ok" || !route) throw new Error("No drivable road route was found.");

  return {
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
  };
}

function buildDayScene(dayData: DayPlan, hotels: HotelSuggestion[]) {
  const validActivities = (dayData.activities || []).filter(
    (act) => typeof act.latitude === "number" && typeof act.longitude === "number"
  );

  const objects: any[] = [];

  // Connect daily activities in chronological order with a dashed/colored path
  if (validActivities.length > 1) {
    objects.push({
      type: "path",
      id: `day-${dayData.day}-route`,
      geometry: {
        points: validActivities.map((a) => ({ latitude: a.latitude, longitude: a.longitude }))
      },
      style: { color: "#1f5743", width: 4, opacity: 0.85 }
    });
  }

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

export function MapView() {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<MapRenderer | null>(null);

  const [startCity, setStartCity] = useState("");
  const [endCity, setEndCity] = useState("");
  const [duration, setDuration] = useState("2");
  const [budget, setBudget] = useState("moderate");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [weatherSummary, setWeatherSummary] = useState("");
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

    setLoading(true);
    setMessage("Drawing highway route & consulting AI travel planner...");
    setWeatherSummary("");
    setHotels([]);
    setItinerary([]);

    try {
      // 1. Draw base highway route immediately
      const roadScene = await buildRoadScene(startCity.trim(), endCity.trim());
      setBaseRoadScene(roadScene);
      setActiveDay(0);

      // 2. Fetch AI Itinerary from Backend (Port 4000)
      const backendResponse = await fetch("http://localhost:4000/api/v1/planning/generate-map", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: startCity.trim(),
          destination: endCity.trim(),
          duration: parseInt(duration, 10),
          budget
        }),
      });

      if (!backendResponse.ok) {
        throw new Error(`Server responded with ${backendResponse.status}`);
      }

      const aiData = await backendResponse.json();

      if (aiData.message) setMessage(aiData.message);
      if (aiData.weatherSummary) setWeatherSummary(aiData.weatherSummary);
      if (Array.isArray(aiData.hotelSuggestions)) setHotels(aiData.hotelSuggestions);

      if (Array.isArray(aiData.itinerary) && aiData.itinerary.length > 0) {
        setItinerary(aiData.itinerary);
        setActiveDay(1); // Automatically switch map & sidebar to Day 1
      }
    } catch (error) {
      console.error("Error:", error);
      setMessage(error instanceof Error ? error.message : "An error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const currentDayData = itinerary.find((d) => d.day === activeDay);

  return (
    <section className="map-view" style={{ display: "flex", height: "100vh", fontFamily: "system-ui, sans-serif" }}>
      {/* LEFT SIDEBAR: Controls, Weather, Hotels & Day-by-Day Itinerary */}
      <div style={{ width: "440px", padding: "20px", overflowY: "auto", borderRight: "1px solid #ddd", backgroundColor: "#fafafa", display: "flex", flexDirection: "column", gap: "18px" }}>
        
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "10px", background: "#fff", padding: "15px", borderRadius: "8px", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>
          <h2 style={{ margin: "0 0 6px 0", fontSize: "1.25rem", color: "#1f5743" }}>AI Travel Planner</h2>
          <div style={{ display: "flex", gap: "8px" }}>
            <input type="text" value={startCity} onChange={(e) => setStartCity(e.target.value)} placeholder="Origin (e.g., Delhi)" disabled={loading} style={{ flex: 1, padding: "8px", borderRadius: "4px", border: "1px solid #ccc" }} />
            <input type="text" value={endCity} onChange={(e) => setEndCity(e.target.value)} placeholder="Destination (e.g., Jaipur)" disabled={loading} style={{ flex: 1, padding: "8px", borderRadius: "4px", border: "1px solid #ccc" }} />
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <label style={{ display: "flex", flexDirection: "column", flex: 1, fontSize: "0.8rem", color: "#555" }}>
              Days
              <input type="number" value={duration} onChange={(e) => setDuration(e.target.value)} min="1" max="10" disabled={loading} style={{ padding: "7px", marginTop: "3px", borderRadius: "4px", border: "1px solid #ccc" }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", flex: 2, fontSize: "0.8rem", color: "#555" }}>
              Budget Tier
              <select value={budget} onChange={(e) => setBudget(e.target.value)} disabled={loading} style={{ padding: "7px", marginTop: "3px", borderRadius: "4px", border: "1px solid #ccc" }}>
                <option value="budget">Budget (&lt; ₹5k)</option>
                <option value="moderate">Moderate (₹5k–₹20k)</option>
                <option value="luxury">Luxury (₹20k–₹50k)</option>
              </select>
            </label>
          </div>

          <button type="submit" disabled={loading || !startCity.trim() || !endCity.trim()} style={{ padding: "10px", backgroundColor: "#1f5743", color: "#fff", border: "none", borderRadius: "5px", fontWeight: "bold", cursor: loading ? "wait" : "pointer" }}>
            {loading ? "Researching Live Prices & Weather..." : "Plan My Trip"}
          </button>
        </form>

        {/* Trip Overview & Live Weather Card */}
        {(message || weatherSummary) && (
          <div style={{ backgroundColor: "#fff", padding: "14px", borderRadius: "8px", borderLeft: "4px solid #1f5743", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
            {message && <p style={{ margin: "0 0 8px 0", fontSize: "0.92rem", lineHeight: 1.4, color: "#222" }}>{message}</p>}
            {weatherSummary && (
              <div style={{ fontSize: "0.85rem", backgroundColor: "#eef6f3", padding: "8px 10px", borderRadius: "5px", color: "#1f5743" }}>
                <strong>Live Weather:</strong> {weatherSummary}
              </div>
            )}
          </div>
        )}

        {/* Hotel Recommendations Section */}
        {hotels.length > 0 && (
          <div style={{ backgroundColor: "#fff", padding: "14px", borderRadius: "8px", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
            <h3 style={{ margin: "0 0 10px 0", fontSize: "1rem", color: "#2b6cb0" }}>Recommended Stays ({budget})</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {hotels.map((hotel, idx) => (
                <div key={idx} style={{ padding: "10px", backgroundColor: "#f7fafc", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", fontSize: "0.9rem" }}>
                    <span>{hotel.name}</span>
                    <span style={{ color: "#1f5743" }}>{hotel.pricePerNight}</span>
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "#4a5568", marginTop: "4px" }}>
                    Rating: {hotel.rating} • {hotel.bookingTip}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Day-by-Day Navigation & Activities */}
        {itinerary.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            
            {/* Day Toggle Strip + Prev/Next Buttons */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setActiveDay(0)}
                style={{
                  padding: "6px 10px", borderRadius: "5px", border: "none", cursor: "pointer", fontSize: "0.82rem",
                  backgroundColor: activeDay === 0 ? "#b35e3d" : "#e2e8f0",
                  color: activeDay === 0 ? "#fff" : "#333", fontWeight: activeDay === 0 ? "bold" : "normal"
                }}
              >
                Full Route
              </button>

              {itinerary.map((d) => (
                <button
                  key={d.day}
                  type="button"
                  onClick={() => setActiveDay(d.day)}
                  style={{
                    padding: "6px 12px", borderRadius: "5px", border: "none", cursor: "pointer", fontSize: "0.85rem",
                    backgroundColor: activeDay === d.day ? "#1f5743" : "#e2e8f0",
                    color: activeDay === d.day ? "#fff" : "#333", fontWeight: activeDay === d.day ? "bold" : "normal"
                  }}
                >
                  Day {d.day}
                </button>
              ))}
            </div>

            {/* Back / Next Day Quick Controls */}
            {activeDay > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <button
                  type="button"
                  disabled={activeDay <= 1}
                  onClick={() => setActiveDay((prev) => Math.max(1, prev - 1))}
                  style={{ padding: "4px 10px", fontSize: "0.8rem", cursor: activeDay <= 1 ? "not-allowed" : "pointer" }}
                >
                  ← Prev Day
                </button>
                <span style={{ fontSize: "0.85rem", fontWeight: "bold", color: "#555" }}>
                  Showing Day {activeDay} of {itinerary.length} on Map
                </span>
                <button
                  type="button"
                  disabled={activeDay >= itinerary.length}
                  onClick={() => setActiveDay((prev) => Math.min(itinerary.length, prev + 1))}
                  style={{ padding: "4px 10px", fontSize: "0.8rem", cursor: activeDay >= itinerary.length ? "not-allowed" : "pointer" }}
                >
                  Next Day →
                </button>
              </div>
            )}

            {/* Active Day Card List */}
            {currentDayData ? (
              <div style={{ backgroundColor: "#fff", padding: "15px", borderRadius: "8px", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
                <h3 style={{ margin: "0 0 4px 0", color: "#1f5743" }}>
                  Day {currentDayData.day}: {currentDayData.theme}
                </h3>
                {currentDayData.weatherNote && (
                  <p style={{ margin: "0 0 12px 0", fontSize: "0.8rem", color: "#666", fontStyle: "italic" }}>
                    {currentDayData.weatherNote}
                  </p>
                )}

                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {currentDayData.activities.map((act, idx) => (
                    <div key={idx} style={{ padding: "12px", backgroundColor: "#fdfdfd", borderLeft: "4px solid #b35e3d", borderRadius: "4px", border: "1px solid #eee", borderLeftWidth: "4px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", fontSize: "0.92rem", marginBottom: "4px" }}>
                        <span>{idx + 1}. {act.title}</span>
                        <span style={{ fontSize: "0.78rem", color: "#b35e3d", backgroundColor: "#fff5f0", padding: "2px 6px", borderRadius: "4px" }}>{act.time}</span>
                      </div>
                      <p style={{ margin: "0 0 6px 0", fontSize: "0.86rem", color: "#444", lineHeight: 1.4 }}>{act.description}</p>
                      <div style={{ fontSize: "0.8rem", fontWeight: "bold", color: "#1f5743" }}>
                        Est. Cost: {act.estimatedCost}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ padding: "12px", backgroundColor: "#fff", borderRadius: "8px", fontSize: "0.9rem", color: "#555" }}>
                Viewing full intercity highway route. Select <strong>Day 1</strong> above to zoom into daily activity markers.
              </div>
            )}
          </div>
        )}
      </div>

      {/* RIGHT PANEL: Interactive Map */}
      <div ref={mapContainer} className="map-container" style={{ flex: 1, height: "100%" }} />
    </section>
  );
}