// HTTP layer for Module 6. Each handler reads the request, calls ChatService
// and shapes the JSON; the rules live in the service.
class ChatController {
  #chatService;

  constructor({ chatService }) {
    this.#chatService = chatService;
  }

  // GET /api/chats — the user's event chats with unread counts (FR-CHAT-10)
  chats = async (req, res) => {
    res.json({ chats: await this.#chatService.chats(req.user) });
  };

  // GET /api/events/:id/chat?before= — latest 50 or the 50 before (FR-CHAT-04)
  messages = async (req, res) => {
    const beforeId = req.validatedQuery?.before ?? null;
    const { event, readOnly, canModerate, messages, hasMore } = await this.#chatService.open(req.user, req.params.id, { beforeId });
    res.json({ chat: { event: event.toSummaryJSON(), readOnly, canModerate }, messages, hasMore });
  };

  // GET /api/events/:id/chat/members
  members = async (req, res) => {
    res.json({ members: await this.#chatService.members(req.user, req.params.id) });
  };

  // POST /api/events/:id/chat { body } — UC-11
  send = async (req, res) => {
    res.status(201).json({ message: await this.#chatService.send(req.user, req.params.id, req.body.body) });
  };

  // DELETE /api/chat/:messageId — UC-12
  remove = async (req, res) => {
    res.json({ message: await this.#chatService.remove(req.user, req.params.messageId) });
  };
}

module.exports = ChatController;
