# Book a Ride — Driver and Dispatch Operations

## Customer workflow

- Customers create a ride request with pickup and destination labels, passenger count, and optional GPS coordinates.
- Customers can cancel requests while the ride is in `requested` or `assigned`.
- Cancellation is an authenticated owner-only operation: `PATCH /api/rides/:rideId/cancel`.
- Customers can open ride details. Expanded details are refreshed with the ride list while the page is visible.
- Driver identity and vehicle details are shown only for approved drivers assigned to that customer's ride.
- Driver coordinates are projected only for an assigned/active ride and only when the latest location is less than two minutes old.
- Road-fare calculations are estimates only. Pricing and payment activation remain separate controls.

## Driver workflow

- Driver portal: `/driver-portal.html`.
- Driver profile: `GET/PUT /api/driver/profile`.
- Profile changes are locked while the driver has an active assigned trip. A changed profile requires verification again.
- Only approved drivers can switch between available and offline.
- A busy driver cannot switch availability or edit vehicle/profile details until the active trip is resolved.
- GPS sharing is opt-in through browser permission and runs only while the driver is online. The browser stops its watch when the driver goes offline, signs out, or leaves the page.
- Location endpoint: `PATCH /api/driver/location`; latitude and longitude are range-checked and stored in the private driver profile record.
- Assigned trip status changes: `PATCH /api/driver/rides/:rideId/status`.
- Driver status lifecycle: assigned → accepted → driver_arriving → in_progress → completed.

## Administrator workflow

- Driver verification: `/admin-ride-drivers.html`.
- Dispatch centre: `/admin-ride-operations.html`.
- Both pages require the authenticated `admin:products:manage` capability on the API.
- Administrators assign only approved and available drivers to requested rides.
- Administrative assignment and status changes require an audit reason (8–500 characters).
- Administrators can cancel requested, assigned, accepted, or driver_arriving rides, and mark an in-progress ride completed.
- When a trip is cancelled or completed, the assigned driver is returned to available only if no other active ride remains.
- Driver verification decisions are recorded in the driver audit table.

## Database and safety

- Driver GPS fields are private columns on `ride_private.driver_profiles`: `last_latitude`, `last_longitude`, and `location_updated_at`.
- Latitude and longitude have database range constraints.
- Ride requests and events remain in `ride_private`; anonymous and authenticated direct table access is revoked.
- Do not fabricate GPS coordinates or route distances. If the browser denies GPS, the driver can still manage the trip, but customer location tracking will show no current position.
- No customer payment is collected by cancellation, dispatch, driver onboarding, or fare-estimate endpoints.
- Paystack and M-Pesa Till checkout remain disabled until separately configured and explicitly activated.
