// Permission names checked with user.can(...). Each User subclass returns the
// set it is allowed (SDS 3.2). Later modules add names here as they need them.
const PERMISSIONS = Object.freeze({
  USER_MANAGE: 'user:manage',
  SETTINGS_MANAGE: 'settings:manage',
  VENUE_MANAGE: 'venue:manage',
  EVENT_CREATE: 'event:create',
  EVENT_MANAGE_ANY: 'event:manage-any',
  JUDGE_ASSIGN: 'judge:assign',
  REGISTRATION_CREATE: 'registration:create',
  REGISTRATION_VIEW_OWN_EVENTS: 'registration:view-own-events',
  PAYMENT_SUBMIT: 'payment:submit',
  PAYMENT_VERIFY: 'payment:verify',
  PAYMENT_VIEW_ALL: 'payment:view-all',
  SCORE_SUBMIT: 'score:submit',
  RESULTS_PUBLISH: 'results:publish',
  CHAT_MODERATE: 'chat:moderate',
  CHAT_MODERATE_ANY: 'chat:moderate-any',
  ACCOMMODATION_REQUEST: 'accommodation:request',
  ACCOMMODATION_MANAGE: 'accommodation:manage',
  HOSTEL_MANAGE: 'hostel:manage', // Admin only: rooms, prices, payments, manual allocation
  SPONSORSHIP_BUY: 'sponsorship:buy',
  SPONSORSHIP_MANAGE: 'sponsorship:manage',
  PACKAGE_MANAGE: 'package:manage',
  REPORT_VIEW_OWN: 'report:view-own',
  REPORT_VIEW_ALL: 'report:view-all',
});

module.exports = PERMISSIONS;
