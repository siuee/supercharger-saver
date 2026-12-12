# Supercharger Saver

Compare Tesla Find Us per-kWh schedules near a location now and over the next 24 hours. No localhost / Tampermonkey dependency for visitors.

## Data flow

GitHub Actions runs npm run scrape daily at 11:27 UTC. It loads the US catalog (Supercharge.info provides locations only when Tesla is unavailable), requests Tesla Find Us charger details once per unique station, validates complete daily schedules, and stores station-local windows in Neon. A failed fetch preserves the last successful record. The job stops on HTTP 401, 403, 429 or repeated errors. No paid services are invoked by the daily workflow.

GET /api/stations?lat=32.814&lng=-96.9489&radius=10 returns nearby stops with one bulk price query. GET /api/pricing?id=45384 returns one station. Both use the same source and age checks. The shared catalog is cached in memory, with a network fallback on cold start if the database catalog is missing or older than seven days. Visitor requests never fetch station prices or write GPS coordinates to the database.

Only Tesla schedules less than 24 hours old qualify. Historical Tesla schedules up to 30 days old appear separately in history. Estimates, demo values, unverified submissions, demand-based tariffs, weekday-specific schedules and per-minute rates are excluded. The browser evaluates the next 1,440 minutes in station time. Check the Tesla app before charging.

## Operations

Use the same Neon DATABASE_URL for Vercel Production and GitHub Actions secrets. Deploy main with Node 22, npm run build and public output. The collector initializes the schema. Run Daily price scraper manually from Actions to populate the database. Inspect /api/status and the workflow log for coverage. Access to Tesla is required. If the runner cannot access Tesla, use an authorized environment with npm ci and npm run scrape. Never commit credentials.

GitHub Actions is the only scheduled writer. Legacy scraper scripts and optional Redis admin routes are not part of the scheduled path. Do not run the old aggregator scripts against production. Public scout submissions are disabled. Set a long random CRON_SECRET only if using authenticated operator endpoints.

## Local checks

Run npm ci, npm test and npm run build, then npm run dev.
