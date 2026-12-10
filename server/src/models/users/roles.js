// The five concrete roles (SDS 3.2). Each one overrides the same methods of
// User; menus follow SDS 6.2 "Navigation by Role".
const User = require('./User');
const P = require('./permissions');

class Admin extends User {
  static ROLE = 'admin';

  getRole() {
    return Admin.ROLE;
  }

  permissions() {
    return new Set(Object.values(P)); // everything
  }

  getDashboard() {
    return {
      title: 'Admin dashboard',
      widgets: ['adminSummary', 'liveEvents', 'notifications'], // built by DashboardService for this user only
      menu: [
        { label: 'Dashboard', path: '/admin' },
        { label: 'Users', path: '/admin/users' },
        { label: 'Venues', path: '/admin/venues' },
        { label: 'Packages', path: '/admin/packages' },
        { label: 'Settings', path: '/admin/settings' },
        { label: 'Payments', path: '/admin/payments' },
        { label: 'Hostel', path: '/admin/hostel' },
        { label: 'Reports', path: '/reports' },
        { label: 'All chats', path: '/chat' },
      ],
    };
  }

  canJoinChat() {
    return true; // Admins may read and moderate any chat.
  }
}

class Organizer extends User {
  static ROLE = 'organizer';

  getRole() {
    return Organizer.ROLE;
  }

  permissions() {
    return new Set([
      P.EVENT_CREATE,
      P.JUDGE_ASSIGN,
      P.REGISTRATION_VIEW_OWN_EVENTS,
      P.PAYMENT_VERIFY,
      P.RESULTS_PUBLISH,
      P.CHAT_MODERATE,
      P.ACCOMMODATION_MANAGE,
      P.SPONSORSHIP_MANAGE,
      P.REPORT_VIEW_OWN,
    ]);
  }

  getDashboard() {
    return {
      title: 'Organizer dashboard',
      widgets: ['organizerSummary', 'organizerEvents', 'notifications'], // built by DashboardService for this user only
      menu: [
        { label: 'Dashboard', path: '/organizer' },
        { label: 'My events', path: '/organizer/events' },
        { label: 'Venue schedule', path: '/organizer/venues' },
        { label: 'Registrations', path: '/organizer/registrations' },
        { label: 'Verify payments', path: '/organizer/payments' },
        { label: 'Judges', path: '/organizer/judges' },
        { label: 'Event chat', path: '/chat' },
        { label: 'Sponsors', path: '/organizer/sponsors' },
        { label: 'Guests', path: '/organizer/accommodation' },
        { label: 'Reports', path: '/reports' },
      ],
    };
  }

  canJoinChat(event) {
    return event.organizerId === this.getId(); // only their own events
  }
}

class Participant extends User {
  static ROLE = 'participant';
  #university;

  constructor(props) {
    super(props);
    this.#university = props.university ?? null;
  }

  getRole() {
    return Participant.ROLE;
  }

  getUniversity() {
    return this.#university;
  }

  permissions() {
    return new Set([P.REGISTRATION_CREATE, P.PAYMENT_SUBMIT, P.ACCOMMODATION_REQUEST]);
  }

  getDashboard() {
    return {
      title: 'Participant dashboard',
      widgets: ['participantSummary', 'upcomingRounds', 'myResults', 'notifications'], // built by DashboardService for this user only
      menu: [
        { label: 'Dashboard', path: '/participant' },
        { label: 'Browse events', path: '/events' },
        { label: 'My registrations', path: '/participant/registrations' },
        { label: 'Payments', path: '/payments' },
        { label: 'Event chat', path: '/chat' },
        { label: 'Accommodation', path: '/participant/accommodation' },
        { label: 'Leaderboards', path: '/leaderboards' },
      ],
    };
  }

  canJoinChat(event, ctx = {}) {
    return ctx.hasConfirmedRegistration === true;
  }

  profileFields() {
    return { university: this.#university };
  }
}

class Judge extends User {
  static ROLE = 'judge';

  getRole() {
    return Judge.ROLE;
  }

  permissions() {
    return new Set([P.SCORE_SUBMIT]);
  }

  getDashboard() {
    return {
      title: 'Judge dashboard',
      widgets: ['judgeRounds', 'notifications'], // built by DashboardService for this user only
      menu: [
        { label: 'Dashboard', path: '/judge' },
        { label: 'Score teams', path: '/judge/scoring' },
        { label: 'Event chat', path: '/chat' },
        { label: 'Leaderboards', path: '/leaderboards' },
      ],
    };
  }

  canJoinChat(event, ctx = {}) {
    return ctx.isAssignedJudge === true;
  }
}

class Sponsor extends User {
  static ROLE = 'sponsor';
  #companyName;

  constructor(props) {
    super(props);
    this.#companyName = props.companyName ?? null;
  }

  getRole() {
    return Sponsor.ROLE;
  }

  getCompanyName() {
    return this.#companyName;
  }

  permissions() {
    return new Set([P.SPONSORSHIP_BUY, P.PAYMENT_SUBMIT]);
  }

  getDashboard() {
    return {
      title: 'Sponsor dashboard',
      widgets: ['sponsorships', 'notifications'], // built by DashboardService for this user only
      menu: [
        { label: 'Dashboard', path: '/sponsor' },
        { label: 'Packages', path: '/sponsor/packages' },
        { label: 'Payments', path: '/payments' },
        { label: 'Deliverables', path: '/sponsor/deliverables' },
      ],
    };
  }

  canJoinChat() {
    return false; // Sponsors never join event chats.
  }

  profileFields() {
    return { companyName: this.#companyName };
  }
}

module.exports = { Admin, Organizer, Participant, Judge, Sponsor };
