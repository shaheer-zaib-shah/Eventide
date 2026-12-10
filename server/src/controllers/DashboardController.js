// HTTP layer for the role dashboards (Module 10).
class DashboardController {
  #dashboards;

  constructor({ dashboardService }) {
    this.#dashboards = dashboardService;
  }

  // GET /api/dashboard: the logged-in user's own dashboard, whatever their role.
  show = async (req, res) => {
    res.json({ dashboard: await this.#dashboards.dashboard(req.user) });
  };
}

module.exports = DashboardController;
