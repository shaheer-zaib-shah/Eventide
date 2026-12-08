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

  convention = async (req, res) => {
    const settings = await this.#settingsService.getConvention();
    res.json({ convention: settings.toPublicJSON() });
  };

  // PUT /api/settings/convention (admin)
  updateConvention = async (req, res) => {
    const settings = await this.#settingsService.updateConvention(req.body);
    res.json({ convention: settings.toPublicJSON() });
  };
}

module.exports = SystemController;
