class UserController {
  #userService;
  #authService;

  constructor({ userService, authService }) {
    this.#userService = userService;
    this.#authService = authService;
  }

  // GET /api/users/me — own profile plus the role's menu (FR-UM-06, FR-UM-08).
  me = async (req, res) => {
    res.json({ user: req.user.toPublicJSON(), dashboard: req.user.getDashboard() });
  };

  // PATCH /api/users/me
  updateMe = async (req, res) => {
    const user = await this.#userService.updateProfile(req.user, req.body);
    res.json({ user: user.toPublicJSON() });
  };

  // POST /api/users/me/password -> 204
  changePassword = async (req, res) => {
    await this.#userService.changePassword(req.user, req.body.currentPassword, req.body.newPassword);
    res.status(204).end();
  };

  // GET /api/users (admin) — search and filter (FR-UM-07).
  list = async (req, res) => {
    const { q, role, status, page, pageSize } = req.validatedQuery;
    const { users, total } = await this.#userService.listUsers({
      q: q || null,
      role: role || null,
      isActive: status ? status === 'active' : null,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });
    res.json({ users: users.map((u) => u.toPublicJSON()), page, pageSize, total });
  };

  // POST /api/users (admin) — create an Organizer or Judge (FR-UM-03).
  createStaff = async (req, res) => {
    const user = await this.#authService.createStaffAccount(req.body);
    res.status(201).json({ user: user.toPublicJSON() });
  };

  // PATCH /api/users/:id/status (admin) — deactivate / reactivate.
  setStatus = async (req, res) => {
    const user = await this.#userService.setActive(req.user, req.params.id, req.body.isActive);
    res.json({ user: user.toPublicJSON() });
  };
}

module.exports = UserController;
