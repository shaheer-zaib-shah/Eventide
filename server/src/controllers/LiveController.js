// HTTP layer for Module 7: the live stream and the notification bell.
class LiveController {
  #liveService;
  #notificationService;

  constructor({ liveService, notificationService }) {
    this.#liveService = liveService;
    this.#notificationService = notificationService;
  }

  // POST /api/live/token — a 60-second token for opening the stream
  token = async (req, res) => {
    res.status(201).json(this.#liveService.issueStreamToken(req.user));
  };

  // GET /api/live?token=&channels=event:1,chat:1 — server-sent events
  stream = async (req, res) => {
    await this.#liveService.open(req.query.token, req.query.channels, res);
  };

  // GET /api/notifications
  list = async (req, res) => {
    res.json(await this.#notificationService.list(req.user));
  };

  // POST /api/notifications/:id/read
  markRead = async (req, res) => {
    res.json(await this.#notificationService.markRead(req.user, req.params.id));
  };

  // POST /api/notifications/read-all
  markAllRead = async (req, res) => {
    res.json(await this.#notificationService.markAllRead(req.user));
  };
}

module.exports = LiveController;
