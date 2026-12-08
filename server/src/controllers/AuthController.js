class AuthController {
  #authService;

  constructor({ authService }) {
    this.#authService = authService;
  }

  // POST /api/auth/signup -> 201 (FR-UM-01). The user logs in on the next screen.
  signUp = async (req, res) => {
    const user = await this.#authService.signUp(req.body);
    res.status(201).json({ user: user.toPublicJSON() });
  };

  // POST /api/auth/login -> 200 { token, user, menu } (FR-UM-04).
  login = async (req, res) => {
    const { token, user } = await this.#authService.login(req.body.email, req.body.password);
    res.json({ token, user: user.toPublicJSON(), dashboard: user.getDashboard() });
  };
}

module.exports = AuthController;
