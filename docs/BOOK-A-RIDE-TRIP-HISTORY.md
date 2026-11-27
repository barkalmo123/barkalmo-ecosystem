# Book a Ride — Trip history

Ride lifecycle events are stored in `ride_private.ride_events` in the same transaction as the corresponding booking, assignment, cancellation, or driver status change.

## History endpoints

- `GET /api/rides/:rideId/events` — customer history, restricted to the ride owner.
- `GET /api/driver/rides/:rideId/events` — driver history, restricted to the currently assigned driver.
- `GET /api/admin/rides/:rideId/events` — administrator operational history, protected by `admin:products:manage`.

All endpoints return events in chronological order with event type, previous/next status, and timestamp. Customer and driver projections deliberately omit administrator audit reasons and actor account identifiers. The admin projection includes the recorded reason for operational review.

## User interfaces

- Customer trip details show the chronological lifecycle.
- Driver workspace provides a trip-history expander.
- Administrator dispatch centre provides operational history including audit reasons.

## Scope and limitations

This is durable in-product trip history, not push delivery. No SMS, email, WhatsApp, or external notification provider is configured or invoked by this feature. Driver GPS remains separately permission-based and is not included in event history. Pricing and checkout remain fail-closed; this history work does not enable payment.
