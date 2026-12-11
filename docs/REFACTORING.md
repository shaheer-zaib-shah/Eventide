# Eventide — Refactoring write-up

Each refactoring below changed how the code is organised without changing what it does. For each one: the smell, the technique, the commits before and after, and how we showed behaviour stayed the same. Commit hashes are on `main`.

---

## R-1 · Extract Class: `VenueScheduler` out of `EventController`

**Smell.** In Module 2 the venue booking rules (BR-01 no clash, BR-02 enough seats, no archived venue) were first written straight into `EventController`, once in `create` and again in `addRound`. The controller reached past the service into `VenueRepository`, so an HTTP class held business rules, the same 20 lines existed twice, and the rules could not be tested without the web layer.

Before (`server/src/controllers/EventController.js`, commit `b7e6410`), repeated in both methods:

```js
// Venue booking checks (BR-01 clash, BR-02 capacity).
const venue = await this.#venueRepository.findById(data.venueId);
if (venue.isArchived) {
  throw new RuleViolationError(`${venue.name} is archived and takes no new bookings.`, { field: 'venueId' });
}
const bookings = await this.#venueRepository.bookingsNear(venue.id, slot);
// ... loop over bookings, compare times, build the clash error ...
// ... compare venue.capacity with the seats the event needs ...
```

**Technique.** *Extract Class* (Fowler), then *Move Method*: the checks moved into a new `server/src/services/VenueScheduler.js`, called by `EventService`. The controller now only maps HTTP to the service.

After (commit `0c1a84c`):

```js
class VenueScheduler {
  static groupByVenue(rows)          // Map<venueId, Booking[]>, each with a TimeSlot
  static findClash(byVenue, venueId, slot, ignoreRoundIds = [])  // uses TimeSlot.overlaps
  async assertCanBook(...)           // archived + clash + capacity, one place
}
```

**Kept the same.** The Module 2 API tests passed unchanged before and after; new unit tests cover `VenueScheduler` with a fake repository (first in `server/tests/unit/events.test.js`, now `server/src/services/VenueScheduler.test.js`, see R-5). The extracted class was then reused by every later time or venue change (editing events, moving rounds) without copying the rules again.

---

## R-2 · Replace Conditional with Polymorphism: payments for different items

**Smell.** In Module 4 a payment could only pay for a registration, and `PaymentService` knew that directly: it locked the registration, confirmed it on verify and notified its team. Module 8 needed sponsorship payments and Module 9 hostel stays. Adding them with `if (type === 'registration') … else if (type === 'sponsorship') …` in every step (submit, verify, reject, notify) would have spread one decision across the whole service.

**Technique.** *Replace Conditional with Polymorphism* plus a *Factory*. The abstract `Payment` class declares what differs per item, and each subclass implements it:

| Hook on `Payment` | `RegistrationPayment` | `SponsorshipPayment` | `AccommodationPayment` |
|---|---|---|---|
| `lockItem()` | lock the registration | lock the sponsorship | lock the stay request |
| `onVerified()` | confirm the place | activate, create deliverables | give a room or wait-list |
| `reviewerId()` | event organizer | event organizer | `null`: the Admin |
| `announceReview()` | tell the payer and team | tell the sponsor | tell the guest (and the Admins if wait-listed) |

`PaymentFactory` builds the right subclass from `payment_type`, and `PaymentService` keeps one small table (`#kinds`) of where each item lives. The verify flow itself has no branch on the type.

**Commits.** `176ba3f` (Module 4, registrations only) → `c9dd65d` (Module 8: hooks and `#kinds` introduced, sponsorships added) → `de2fed9` (Module 9: hostel stays added as a third subclass with no change to the verify or reject flow).

**Kept the same.** All Module 4 payment tests kept passing in Module 8; each subclass has its own test beside it (`RegistrationPayment.test.js`, `SponsorshipPayment.test.js`, `AccommodationPayment.test.js`, `PaymentFactory.test.js`).

---

## R-3 · Remove duplicated rule in SQL: one function for expiring seat holds

**Smell.** The FR-REG-06 rule "an unpaid hold expires after its time, unless a payment is under review" lived in `fn_expire_holds()` (Module 4). Module 7 needed the same expiry to also say *which* registrations expired, so their members could be notified. Copying the `UPDATE … WHERE …` into a second function would have left two copies of the rule to keep in step.

**Technique.** *Extract Function* in SQL: `fn_expire_holds_list()` (in `database/schema/070_notifications.sql`) now holds the rule and returns each expired registration; `fn_expire_holds()` only counts from it.

**Commit.** `5780cb3` (Module 7).

**Kept the same.** The Module 4 database tests for hold expiry (`040_payments.test.js`) pass unchanged; `070_notifications.test.js` covers the list version.

---

## R-4 · Extract Component: shared pieces of the screens

**Smell.** Two screens needing the same widget started out with their own copies.

**Technique.** *Extract Component* (Extract Function for React):

- `client/src/components/StayActions.jsx`: the check-in and check-out button for a hostel guest, used by the Admin's Hostel page and the organizer's Guests page (commit `de2fed9`).
- `client/src/components/BarList.jsx`: the single-colour bar chart with values on the bars, first written inside `ReportsPage.jsx` in Module 9 and moved out in Module 10 so the dashboards draw the same chart (commit `e2c5d62`).

**Kept the same.** `ReportsPage.test.jsx` passed unchanged after `BarList` was extracted; `BarList.test.jsx` tests it on its own.

---

## R-5 · Move tests beside the code they test

**Smell.** Tests were collected in `server/tests/unit/` and `server/tests/api/`, away from the code. It was hard to see which file had tests, and a test file could test many unrelated files.

**Technique.** *Move* (file structure): every test file now sits next to the file it tests (`X.js` → `X.test.js`, SQL files → `NNN_x.test.js`), one test file per tested file. Jest finds them under `server/src`, `server/scripts` and `database/`.

**Commit.** `516c903`.

**Kept the same.** Test code unchanged; the same results before and after the move (server 271/271, client 60/60).

---

## Results

- Business rules live in models, services and the database, not in controllers (R-1).
- New item types are added by writing one subclass (R-2): hostel stays in Module 9 needed no change to the payment verify flow.
- Each rule is written once: venue booking (R-1), hold expiry (R-3), bar chart (R-4).
- The full test suite stayed green at every step; the final run is recorded in `docs/TEST_TABLE.md`.
