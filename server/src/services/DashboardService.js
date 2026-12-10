// Module 10: the role dashboards (SDS 3.2). Which widgets a user gets comes
// from their role's getDashboard(); this service builds each one, always from
// the requesting user's own id, so nobody can see another user's dashboard.
const PARTICIPANT_CHATS = 'participant';

class DashboardService {
  #dashboards;
  #notifications;
  #chats;
  #builders;

  constructor({ dashboardRepository, notificationRepository, chatRepository }) {
    this.#dashboards = dashboardRepository;
    this.#notifications = notificationRepository;
    this.#chats = chatRepository;
    const d = dashboardRepository;
    this.#builders = {
      participantSummary: (user) => this.#participantSummary(user),
      upcomingRounds: (user) => d.upcomingRounds(user.getId()),
      myResults: (user) => d.myResults(user.getId()),
      organizerSummary: (user) => d.organizerSummary(user.getId()),
      organizerEvents: (user) => d.organizerEvents(user.getId()),
      judgeRounds: (user) => d.judgeRounds(user.getId()),
      sponsorships: (user) => d.sponsorships(user.getId()),
      adminSummary: () => d.adminSummary(),
      liveEvents: () => d.liveEvents(),
      notifications: (user) => this.#latestNotifications(user),
    };
  }

  /** GET /api/dashboard: { title, role, widgets: { <key>: data } } for this user's role. */
  async dashboard(user) {
    const { title, widgets } = user.getDashboard();
    const built = await Promise.all(
      widgets.map(async (key) => {
        const build = this.#builders[key];
        if (!build) throw new Error(`No dashboard widget called "${key}"`);
        return [key, await build(user)];
      })
    );
    return { title, role: user.getRole(), widgets: Object.fromEntries(built) };
  }

  async #participantSummary(user) {
    const [summary, chats] = await Promise.all([this.#dashboards.participantSummary(user.getId()), this.#chats.chatsFor(user.getId(), PARTICIPANT_CHATS)]);
    const unread = chats.filter((c) => c.unread > 0);
    return { ...summary, unreadChat: { messages: unread.reduce((sum, c) => sum + c.unread, 0), chats: unread.length } };
  }

  async #latestNotifications(user) {
    const [unread, latest] = await Promise.all([this.#notifications.unreadCount(user.getId()), this.#notifications.latestFor(user.getId(), 5)]);
    return { unread, latest };
  }
}

module.exports = DashboardService;
