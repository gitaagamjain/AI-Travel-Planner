# Backend API and Database

The backend is the application's HTTP API and persistence layer. It handles
accounts, saves trip details, provides place and route services, and can persist
an itinerary after deterministic validation.

## What happens to your data?

- Register and sign in through `/api/v1/auth/*`. The database stores a password
  hash, not the original password.
- `POST /api/v1/trips` saves trip details for the signed-in user.
  `GET /api/v1/trips` lists only that user's trips.
- `POST /api/v1/planning/generate-map` returns AI itinerary suggestions. It does
  not save the generated itinerary.
- To save a full itinerary, submit a draft to
  `POST /api/v1/trips/:id/itinerary`. The backend validates it before writing
  the itinerary and activities. The generator's response has a different shape
  and must be adapted to the itinerary draft format first.

The current frontend saves trip inputs for signed-in users; generated day plans
remain in the browser session. Other registered APIs, such as place search,
directions, and activity editing, are available for future frontend flows.

## Database

Local development uses SQLite through Prisma. `DATABASE_URL` selects the
database; the default example points to `backend/prisma/dev.db`.

The schema in `prisma/schema.prisma` contains:

- `User`: account identity and password hash
- `Trip`, `TripDestination`, `TripPreference`: saved trip details
- `Itinerary`, `ItineraryDay`, `Activity`: validated, persisted itineraries
- `Place`: normalized place records referenced by activities

To browse the local database visually, run `npm run db:studio` from this folder.
The application itself accesses data through backend APIs, not directly from
the frontend.

## Run locally

```bash
npm install
cp .env.example .env
npm run db:generate
npm run db:push
npm run dev
```

If `.env` already exists, keep it instead of copying over it. `npm run db:seed`
is optional and creates a demo account and trip.

The AI generation endpoint also needs valid `GEMINI_API_KEY`, `TAVILY_API_KEY`,
and `OPENWEATHER_API_KEY` values in `.env`. The placeholders in `.env.example`
are not working credentials.

## URLs

- API health: `http://localhost:4000/health`
- Interactive API docs: `http://localhost:4000/docs`

In Swagger, register or log in first. Copy the returned JWT, click **Authorize**,
and paste the token to try protected endpoints. The API docs describe real
Express routes; they do not register routes themselves.
