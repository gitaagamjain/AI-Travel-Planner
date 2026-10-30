import { MapView } from "./components/MapView";

export function App() {
  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">AI TRAVEL PLANNER</p>
          <h1>Plan a journey worth remembering.</h1>
          <p className="app-intro">
            Describe the trip you have in mind and explore the route on the map.
          </p>
        </div>
        <span className="connection-status">
          <span className="status-dot" /> Local workspace
        </span>
      </header>
      <MapView />
    </main>
  );
}

