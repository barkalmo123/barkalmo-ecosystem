# Book a Ride: trusted road routing and fare estimates

## Provider contract

The ride API accepts an optional server-side OSRM-compatible routing service. Configure these API-service environment variables:

- `BARKALMO_ROUTING_API_URL`: HTTPS base URL of the trusted OSRM-compatible routing service.
- `BARKALMO_ROUTING_API_TOKEN`: optional bearer token, if required by that service.

The adapter calls `/route/v1/driving/{longitude},{latitude};{longitude},{latitude}?overview=false&steps=false` and requires an `Ok` response with a positive route distance in metres and a non-negative duration in seconds. HTTPS is required, except localhost for development. Redirects are rejected and requests time out.

No public routing provider is selected by default. With the URL unset, fare estimates return `ROUTING_PROVIDER_NOT_CONFIGURED`.

## Customer flow

A customer submits pickup and destination descriptions. For road-distance estimates, both ends must also have coordinates. The pickup can be captured using the browser's permission-based GPS control; destination coordinates can be supplied from a map. Text-only ride requests remain valid, but cannot receive a road-distance estimate until coordinates are present.

The customer may request an estimate at `POST /api/rides/:rideId/estimate`. The API:
1. verifies ownership and that the ride is still requested or assigned;
2. obtains the road route from the configured provider;
3. loads the four active central pricing entries (`ride.booking-base`, `ride.minimum-fare`, `ride.per-kilometre`, `ride.waiting-minute`);
4. calculates an estimate with the shared fare engine.

An estimate is explicitly informational: it is not a final fare, is not written over the ride's final fare fields, and does not initialize payment. Missing route coordinates, provider configuration, route data or pricing prevent an estimate.

## Pricing

Only the Ecosystem administrator's central service-pricing settings are used. All four ride pricing entries must be active and configured as fixed or free, and must share one currency. No fallback rates are embedded in the route provider or customer UI.

## Operational note

Before enabling the provider in production, configure a trusted routing endpoint and test it with known routes in the deployment region. Review provider availability, usage limits, privacy terms and any costs. Never put the provider token in browser code.
