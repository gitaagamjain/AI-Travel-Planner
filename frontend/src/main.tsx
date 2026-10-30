import React from "react";
import ReactDOM from "react-dom/client";
import * as maplibregl from "maplibre-gl";
import { App } from "./App";
import "./styles.css";
import "maplibre-gl/dist/maplibre-gl.css";

maplibregl.setWorkerUrl(
  new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString()
);

// This starter proves the frontend/backend boundary.
// Aagam can replace the visual layer while retaining the API client.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
