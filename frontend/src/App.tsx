import { useEffect, useRef, useState } from "react";
import { apiFetch } from "./api/client";
import { MapView } from "./components/MapView";

type User = {
  id: string;
  email: string;
  name: string;
  currency: string;
};

type Trip = {
  id: string;
  title: string;
  origin: string | null;
  destinations: Array<{ name: string }>;
  startDate: string;
  endDate: string;
  budget: number;
  createdAt: string;
};

type PlanInput = {
  origin: string;
  destination: string;
  duration: number;
  budget: "budget" | "moderate" | "luxury";
  startDate: string;
};

type AuthMode = "login" | "register";

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [showAuthForm, setShowAuthForm] = useState(false);
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [tripLoadError, setTripLoadError] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showProfile) return;

    function handlePointerDown(event: PointerEvent) {
      if (!profileMenuRef.current?.contains(event.target as Node)) {
        setShowProfile(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setShowProfile(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showProfile]);

  useEffect(() => {
    const token = localStorage.getItem("travel_token");
    if (!token) {
      setCheckingSession(false);
      return;
    }

    let active = true;
    apiFetch<{ user: User }>("/auth/me")
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        localStorage.removeItem("travel_token");
        if (active) setAuthError("Your session expired. Please sign in again.");
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setTrips([]);
      setTripLoadError("");
      return;
    }

    let active = true;
    apiFetch<{ trips: Trip[] }>("/trips")
      .then(({ trips: savedTrips }) => {
        if (active) setTrips(savedTrips);
      })
      .catch((error: unknown) => {
        if (active) {
          setTripLoadError(
            error instanceof Error ? error.message : "Could not load saved trips."
          );
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  async function handleAuthSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setAuthBusy(true);

    try {
      const path = authMode === "register" ? "/auth/register" : "/auth/login";
      const body = authMode === "register"
        ? { name: authName.trim(), email: authEmail.trim(), password: authPassword }
        : { email: authEmail.trim(), password: authPassword };
      const result = await apiFetch<{ user: User; token: string }>(path, {
        method: "POST",
        body: JSON.stringify(body)
      });

      localStorage.setItem("travel_token", result.token);
      setUser(result.user);
      setShowAuthForm(false);
      setAuthName("");
      setAuthEmail("");
      setAuthPassword("");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not authenticate.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function saveTrip(input: PlanInput) {
    const startDate = new Date(`${input.startDate}T00:00:00.000Z`);
    if (Number.isNaN(startDate.getTime())) {
      throw new Error("Choose a valid trip start date to save this trip.");
    }

    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + Math.max(0, input.duration - 1));
    const budget = {
      budget: 5000,
      moderate: 20000,
      luxury: 50000
    }[input.budget];

    const result = await apiFetch<{ trip: Trip }>("/trips", {
      method: "POST",
      body: JSON.stringify({
        title: `${input.origin} to ${input.destination}`,
        origin: input.origin,
        destinations: [{ name: input.destination }],
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        travelerCount: 1,
        budget,
        currency: "INR"
      })
    });

    setTrips(currentTrips => [result.trip, ...currentTrips]);
  }

  function handleLogout() {
    localStorage.removeItem("travel_token");
    setUser(null);
    setShowAuthForm(false);
    setShowProfile(false);
    setAuthError("");
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand-lockup">
          <p className="eyebrow">AI TRAVEL PLANNER</p>
          <h1>Plan your next trip.</h1>
          <p className="app-intro">
            Describe the trip you have in mind and explore the route on the map.
          </p>
        </div>
        <div className="account-actions">
          {checkingSession ? (
            <span className="connection-status">Checking account...</span>
          ) : user ? (
            <div className="profile-menu" ref={profileMenuRef}>
              <button
                className="account-button profile-button"
                type="button"
                aria-expanded={showProfile}
                aria-controls="profile-popover"
                onClick={() => setShowProfile(value => !value)}
              >
                My Profile
              </button>
              {showProfile && (
                <section className="profile-popover" id="profile-popover" aria-label="My profile">
                  <div className="profile-summary">
                    <span className="profile-avatar" aria-hidden="true">
                      {user.name.trim().slice(0, 1).toUpperCase() || "U"}
                    </span>
                    <div>
                      <strong>{user.name}</strong>
                      <span>{user.email}</span>
                    </div>
                  </div>
                  <div className="profile-trips-heading">
                    <h2>Your saved trips</h2>
                    <span>{trips.length}</span>
                  </div>
                  {tripLoadError && <p className="form-error" role="alert">{tripLoadError}</p>}
                  {trips.length === 0 && !tripLoadError ? (
                    <p className="guest-note">Your saved trips will appear here after you plan one.</p>
                  ) : (
                    <ul className="profile-trip-list">
                      {trips.slice(0, 4).map(trip => (
                        <li key={trip.id}>
                          <strong>{trip.title}</strong>
                          <span>{trip.destinations.map(destination => destination.name).join(", ")}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button className="account-button secondary profile-sign-out" type="button" onClick={handleLogout}>
                    Sign out
                  </button>
                </section>
              )}
            </div>
          ) : (
            <>
              <button
                className="account-button secondary"
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setShowAuthForm(value => !value);
                  setShowProfile(false);
                  setAuthError("");
                }}
              >
                Sign in
              </button>
              <button
                className="account-button"
                type="button"
                onClick={() => {
                  setAuthMode("register");
                  setShowAuthForm(true);
                  setShowProfile(false);
                  setAuthError("");
                }}
              >
                Create account
              </button>
            </>
          )}
        </div>
      </header>

      {authError && !showAuthForm && <p className="account-notice" role="status">{authError}</p>}

      {showAuthForm && !user && (
        <section className="account-panel" aria-labelledby="account-panel-title">
          <div className="account-panel-heading">
            <div>
              <p className="eyebrow">{authMode === "register" ? "NEW ACCOUNT" : "WELCOME BACK"}</p>
              <h2 id="account-panel-title">
                {authMode === "register" ? "Create your account" : "Sign in"}
              </h2>
            </div>
            <button
              className="text-button"
              type="button"
              onClick={() => setShowAuthForm(false)}
              aria-label="Close account form"
            >
              Close
            </button>
          </div>
          <form className="auth-form" onSubmit={handleAuthSubmit}>
            {authMode === "register" && (
              <label>
                Name
                <input
                  autoComplete="name"
                  minLength={2}
                  maxLength={100}
                  required
                  value={authName}
                  onChange={event => setAuthName(event.target.value)}
                />
              </label>
            )}
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                required
                value={authEmail}
                onChange={event => setAuthEmail(event.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete={authMode === "register" ? "new-password" : "current-password"}
                minLength={authMode === "register" ? 8 : undefined}
                required
                value={authPassword}
                onChange={event => setAuthPassword(event.target.value)}
              />
            </label>
            {authError && <p className="form-error" role="alert">{authError}</p>}
            <button className="account-button" type="submit" disabled={authBusy}>
              {authBusy
                ? "Please wait..."
                : authMode === "register"
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>
          <p className="auth-switch">
            {authMode === "register" ? "Already have an account?" : "New to the planner?"}{" "}
            <button
              className="text-button"
              type="button"
              onClick={() => {
                setAuthMode(authMode === "register" ? "login" : "register");
                setAuthError("");
              }}
            >
              {authMode === "register" ? "Sign in" : "Create an account"}
            </button>
          </p>
          <p className="guest-note">You can continue planning as a guest; guest trips are not saved.</p>
        </section>
      )}

      <MapView onTripSaved={user ? saveTrip : undefined} />
    </main>
  );
}
