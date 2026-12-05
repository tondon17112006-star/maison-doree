# Reservation implementation — PROMPT 06, 30/11/2026

Local acceptance only. Existing 36-model schema/migration is unchanged. Auth/OTP/SMTP are reused unchanged.

- CUSTOMER: `/dat-ban`, `/tai-khoan/dat-ban`, `/tai-khoan/dat-ban/:id`. STAFF/ADMIN: `/nhan-vien/dat-ban` and detail. Login preserves the intended path/query. Staff can create PHONE/WALK_IN reservations without inventing a customer account.
- API prefix `/api/v1`: `GET /reservations/options`, `/reservations/availability`; `POST /reservations`; `GET /me/reservations`, `/reservations/:id`; `PATCH /reservations/:id`; `POST /reservations/:id/cancel`; `GET/POST /staff/reservations`; `PATCH /staff/reservations/:id/status`, `/staff/reservations/:id/table`. Mutations require existing bearer authentication/CSRF. Creation requires UUID `Idempotency-Key`; updates require `version`, status changes also `expectedStatus`. Staff changes/cancellations/reassignments require a reason. No user/role/status/table/duration authority is accepted in customer creation.
- Settings under `booking.*`: durationMinutes=120, bufferBeforeMinutes=0, bufferAfterMinutes=15; user-approved **development** pendingMinutes=15, minAdvanceMinutes=60, maxAdvanceDays=30, changeCutoffMinutes=120, maxPartySize=20, idempotencyHours=48. Existing opening hours 11:00–22:00 daily remain. Settings are JSON `{ "value": number, "source": "..." }`; missing/invalid values block booking. Production rejects demo policies; real operating policy approval is still needed before production.
- API input uses explicit `+07:00`, SQL stores UTC; opening windows support overnight service. Closures and actual active tables, capacities and minimum party sizes are checked. Server selects one or more free tables in one area. Availability is advisory and is rechecked when committing.
- **Writer contract:** SERIALIZABLE transaction → transaction-owned SQL `sp_getapplock('reservation:write')` **before any reads** → sorted area/Vietnam-local-day locks for occupied intervals, including buffers and midnight crossings. Create/reschedule/reassignment/cancel/status/expiry share this protocol. Future booking/order/table-management writers must reuse it. This guarantees supported API writers cannot allocate overlapping blocking reservations; direct DBA SQL is outside that contract. The coordinator deliberately trades throughput for consistency at this restaurant's scale; distributed/multi-process load benchmarking is not claimed.
- PENDING/CONFIRMED/SEATED allocations overlap when `existingFrom < requestedUntil && existingUntil > requestedFrom`. Expired PENDING is never silently ignored: cancellation + HOLD_EXPIRED history/audit/outbox commit together before capacity is released. A 15-second worker (started/stopped with the API) processes batches of 100; reads/writes also expire relevant holds. Version conflicts prevent confirm/cancel races. Holds with non-cancelled orders remain blocked for staff resolution; reservation cancellation never silently cancels an order.
- Idempotency is actor + route + UUID + canonical payload hash, saved atomically with the original response for 48 hours. Payload mismatch/expired key returns 409; expired records are retained rather than silently reused. Retention cleanup can be added separately. Client prevents double submits and retains the same key for a retry in the current form.
- History, audit and `RESERVATION_CHANGED` outbox records are transactional. These events are durable for a future reservation notification/Socket consumer; **no delivery is claimed**. Existing AUTH_OTP worker only handles AUTH_OTP and is unchanged.

Run the frontend on port 5173 before browser verification. PowerShell commands:

```powershell
npm run dev
# In another PowerShell window:
npm run test:reservation:db
npm run test:reservation:browser
npm run test --workspace @maison-doree/server -- src/modules/reservations/reservation.rules.test.ts
npm run test --workspace @maison-doree/client -- src/pages/ReservationPages.test.tsx
```

Tests refuse production. Main SQL/browser fixtures roll back; true two-connection HTTP races need committed, isolated QA6 users/area/table. Those reservations are cancelled, sessions revoked and fixtures soft archived; immutable history/audit/idempotency/outbox remains intentionally, labelled QA6. Original rows are compared after cleanup; active restaurant areas/tables remain 3/20. No real data is deleted. `scripts/cleanup-reservation-fixtures.ts` only archives abandoned QA6 fixtures with no active holds; it refuses active ones. `scripts/configure-reservation-development.ts` only inserts the approved missing local settings, never overwrites existing policies, and refuses production.
