# Supercharger Saver

Compare Tesla Find Us per-kWh schedules near a location now and over the next 24 hours. No localhost / Tampermonkey dependency for visitors.

## Long-distance estimates

Open [the trip planner](https://supercharger-saver.vercel.app/trip.html) from **Plan your charging stop**. Try `Irving, TX to Austin, TX`, set starting charge, then compare cost and time. The first place match is used. Check the displayed route and use coordinates for ambiguous names.

The server sends coordinates to OSRM and projects the catalog onto each leg. Set TRIP_ROUTER to your own OSRM base URL for higher traffic. The public endpoint is best effort. No route history is stored in the app database. Recent places are an optional browser preference.

Select a nearby or itinerary card to center the map on that charger. Station directory cards link to the same map. Buttons and schedule controls retain their own actions.

Arrival estimates use OSRM segment durations scaled to include each step’s turn delays. The default 10% minimum top-up avoids short stops. Choose Any amount for unrestricted price comparisons. Required stops are exempt. Faster alternatives show the impact on total travel time and cost when both plans have complete prices in one currency.

A web worker compares reachable charge levels with a reserve, detour estimates and station-local prices. It checks 24 hourly departures for comparable priced trips. This is a bounded estimate. Verify range, road access and actual rates in the vehicle. Missing rates stay unpriced and older observations require opt-in. Model presets are editable estimates.

Nearby mileage examples use 26 and 29 kWh per 100 miles for 2024 Model 3 and Y Long Range AWD respectively, from the [EPA fuel economy guide](https://www.fueleconomy.gov/feg/pdfs/guides/feg2024.pdf). Consumption varies with configuration and conditions.

## Saved stations and other networks

Expand Other fast chargers to see numbered EV pins for the current page. Select a card to center its pin or choose directions to open Google Maps. Changing pages replaces these pins. Other networks remain separate from Tesla price comparisons.

Choose **☆ Save** on a charger, then open **★ Saved** in the header for map and directions links. Favorites use this browser’s local storage. Each record contains the station ID, display name, address and coordinates. Prices, search terms and the driver’s position are excluded. Clearing browser data or ending a private session can remove favorites. Use Remove to forget one station.

## Data flow

GitHub Actions refreshes worldwide locations and queue membership daily at 11:27 UTC. Scheduled price imports require an authorized source. A failed fetch preserves the last successful record. The job stops on HTTP 401, 403, 429 or repeated errors. No paid services are invoked by the daily workflow.

GET /api/stations?lat=32.814&lng=-96.9489&radius=10 returns nearby stops with one bulk price query. GET /api/pricing?id=45384 returns one station. Both use the same source and age checks. The shared Neon catalog is cached in memory for five minutes per server instance, with a network fallback on cold start if the database catalog is missing or older than seven days. Visitor requests never fetch station prices or write GPS coordinates to the database.

Only Tesla schedules less than 24 hours old qualify. Last-known ranges appear through day seven, then in details alone through day 30. Neither enters rankings. Estimates, demo values, unverified submissions, demand-based tariffs, weekday-specific schedules and per-minute rates are excluded. The browser evaluates the next 1,440 minutes in station time. Check the Tesla app before charging.

## Operations

Use the same Neon DATABASE_URL for Vercel Production and GitHub Actions secrets. Deploy main with Node 22, npm run build and public output. The collector initializes the schema. Run Daily price scraper manually from Actions to populate the database. Inspect /api/status and the workflow log for coverage. Access to Tesla is required. If the runner cannot access Tesla, use an authorized environment with npm ci and npm run scrape. Never commit credentials.

GitHub Actions is the only scheduled writer. Legacy scraper scripts and optional Redis admin routes are not part of the scheduled path. Do not run the old aggregator scripts against production. Public scout submissions are disabled. Set a long random CRON_SECRET only if using authenticated operator endpoints.

## Local checks

Run npm ci, npm test and npm run build, then npm run dev.

## Optional authorized bulk import

For an export you have permission to use, configure GitHub Actions secrets TESLA_FEED_URL (HTTPS) and optionally TESLA_FEED_TOKEN (Bearer). Use a trusted endpoint with no redirects. These are server-side settings only. This is the app's format, not a claimed Tesla endpoint. A provider must supply or adapt its data to this contract.

    {"stations":[{"observedAt":"2026-12-12T21:00:00Z","detail":{"locationSlug":"example","name":"Example","timeZone":"America/Chicago","effectivePricebooks":[]}}]}

Use actual Tesla charger details, including the original observation time and complete effectivePricebooks (see test/tesla-fixture.json). Each slug must be unique and match the catalog. The example has no usable rates. Only stations in both the export and catalog are processed. Invalid or expired records are skipped. When configured the export replaces individual price requests. A failed download never triggers a second collection path. Run Daily price scraper manually after configuring it and check /api/status.

Both price routes share a 60-second cache per running server instance, including negative results. Each instance keeps up to 5,000 stations. Source age is checked again on each request. Neon remains shared across instances.

## Operator-reviewed Tesla charts

Maintainers can supply the optional reviewed JSON input to Daily price scraper instead of a network refresh. Use only independently checked Tesla Find Us schedules. This input is visible in Actions. Never include secrets. Requires an existing station_catalog in Neon.

    {"observedAt":"2026-12-13T00:06:00Z","zone":"America/Chicago","stations":[["example",[0,8,20],[19,40,36],[26,56,50]]]}

Each tuple is Tesla location slug, local start hours starting at midnight, Tesla cents/kWh, and optionally non-member cents/kWh. The chart may begin at 4am. Reorder by local hour. Do not enter congestion fees or demand-dependent prices. Whole-hour schedules use ISO 4217 currency minor units. Set currency on the batch (default USD). For JPY enter whole yen. Never mix currencies or time zones in a batch. Use the original check time, never extend freshness by replaying an old chart. Validate all rows before writing. Each record expires from comparisons after 24 hours.

Run node scripts/world.mjs before the first local scrape. The catalog_only workflow option refreshes international locations without fetching rates. The authorized export supports all matching station IDs worldwide. Location coverage does not imply price coverage. Kilowatt Index is linked as a separate resource and its database is not mirrored.

## Optional worldwide batch worker

The daily catalog job updates price_queue. Run Worldwide price batches with preview checked to validate selection without contacting a feed. Supply GitHub Actions secret TESLA_BATCH_URL only for an authorized HTTPS provider accepting GET with query parameter ids (comma-separated Tesla slugs), returning the documented export format and original timestamps. Optional TESLA_FEED_TOKEN is sent as Bearer. Set repository variable PRICE_BATCHES to enabled only after checking the provider and Neon quota. Remove it to pause. This disables daily bulk import while enabled.

Standard public Linux runner, every five minutes when enabled, up to 33 due IDs per run. Schedules may be delayed or skipped. Attempts age out after 24 hours. Priority uses aggregated station IDs for the nearest eight stops, sampled once per warm server per hour. No visitor identifiers or coordinates are added. Missing records in partial batches wait for the next rotation. Failed batches retry after increasing delays capped at six hours, or a day on 401/403. No old timestamp is extended. The five-minute cadence may keep Neon awake. Check quotas before enabling.

## European secondary source

[ Niek / tesla-superchargers ](https://github.com/Niek/tesla-superchargers) is checked daily at 11:47 UTC by Update Niek European schedules. Only matched public station tariffs are retained, separately from direct observations. Match by Tesla slug and proximity within 150 m or a single nearby candidate within 80 m. Duplicate matches are dropped. Member and user correspond to member and public, respectively. The source may substitute user prices for missing member prices. Time zones are inferred from region. Only complete single-rate kWh windows qualify. A download never renews updatedAt. Direct recent observations take precedence. Older records appear only as last-known or historical prices. The upstream repository lists no explicit reuse license. Review reuse rights before commercial use or redistribution.

## Worldwide Price API

The Import worldwide Price API workflow runs daily at 12:13 UTC or by manual dispatch. scripts/price-api.mjs reads all pages of https://tesla-supercharger-price-api.vercel.app/stations with full=true. Kilowatt Index supplies the figures. Source links on cards identify individual stations. Confirm reuse rights before redistribution.

The importer uses station last_checked, never the API build date, and rejects incomplete snapshots. Neon sync_state holds price-api:<id>, price-api-extra and price-api-report. Only the display schedule is normalized. Dynamic or day-dependent rates are reference ranges only. Location conflicts use the API's coordinates and metadata. The directory endpoint uses offset in multiples of 500 and returns total. Importing does not refresh the upstream API's static stations.json. Its owner must update and deploy that snapshot separately.

## SEO monitoring

The production SEO workflow checks live HTML, canonical URLs, robots, sitemap entries and structured data daily at 13:43 UTC. To enable its optional Google report, enable Search Console API on a dedicated Google Cloud project, give the service account read access to the URL-prefix property https://supercharger-saver.vercel.app/ and store its JSON as the repository Actions secret SEARCH_CONSOLE_READER. Use a restricted account with no other permissions. Never commit the key. The workflow uses only the read-only scope. View the report in the Actions job summary.

The Other fast chargers workflow refreshes a separate public DC index at 10:37 UTC. It accepts unrestricted public listings only and excludes Tesla networks, old free promotions and ambiguous price estimates from Tesla recommendations. Source data is attributed in the nearby panel. The last successful snapshot is retained if the upstream API is unavailable.

### Trip planner motion

The homepage and trip planner share an original SVG landscape and EV. The car moves during route processing and stop cards appear in order. Complete single-currency estimates load [Number Flow](https://21st.dev/@barvian/components/number-flow) on demand. Reduced motion and loading failures keep the formatted total readable. Partial prices retain their unpriced energy warning.

The guide cards and stop transitions adapt the [Spotlight Card](https://21st.dev/@infiniterraetincelle/components/spotlight-card) and [Avara Animated List](https://21st.dev/@algorizetech/components/avara-animated-list) patterns using native CSS. The browser module in `public/vendor` bundles `number-flow@0.6.2` with esbuild using `--bundle --minify --format=esm`. Keep the bundled licenses with it when updating.

The planner opens with a loading screen while the controls initialize. Set the starting charge with the slider or type a percentage. The range preview subtracts the arrival reserve and uses the selected consumption and winter settings. It excludes terrain and traffic. Choose Lowest cost or Fastest trip before searching. Departure bars compare costs against the most expensive priced departure. The main actions adapt [Next Reveal Button](https://21st.dev/@henriquegpb/components/microkit-next-reveal-button) in native CSS with persistent labels for touch users.

### Standard-range examples

The Standard presets use EV Database estimates for 2026 rear-wheel-drive variants. For [Model 3](https://ev-database.org/car/3740/Tesla-Model-3-RWD) and [Model Y](https://ev-database.org/car/3741/Tesla-Model-Y-RWD), divide 60,000 Wh by the estimated mild-weather highway ranges of 445 km and 355 km respectively. This gives 135 and 169 Wh/km after rounding. These examples vary by market and model year. Use the advanced settings to enter the usable capacity and consumption of your own car.

### Finding a route

Type at least two characters in From, To or an added stop. Tap a suggestion or use the arrow keys and Enter. Escape dismisses suggestions. Selecting the final location starts planning automatically and scrolls to the charging plan. Road mileage and driving time exclude charging and detours. Use Find charging stops to recalculate after changing settings. You can also type the full route and submit directly. Search moves focus to the charging plan. Suggestions use Photon and route coordinates go to OSRM via FOSSGIS. Recent route storage remains opt-in.

On desktop, use the wheel over either the nearby or trip map to zoom around the pointer. Move the pointer outside the map to scroll the page or use browser zoom.
