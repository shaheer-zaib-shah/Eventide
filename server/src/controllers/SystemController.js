// HTTP <-> service translation for system endpoints. One service call per
// request, no SQL here (SDS 2.2).
class SystemController {
  #healthService;
  #settingsService;

  constructor({ healthService, settingsService }) {
    this.#healthService = healthService;
    this.#settingsService = settingsService;
  }

  health = async (req, res) => {
    res.json(await this.#healthService.check());
  };

  // GET /api/settings
  settings = async (req, res) => {
    const settings = await this.#settingsService.getSettings();
    res.json({ settings: settings.toPublicJSON() });
  };

  // PUT /api/settings (admin)
  updateSettings = async (req, res) => {
    const settings = await this.#settingsService.updateSettings(req.body);
    res.json({ settings: settings.toPublicJSON() });
  };
}

module.exports = SystemController;
