// HTTP layer for the reports (UC-18). ?format=csv downloads the same report as a file (FR-RPT-05).
class ReportController {
  #reports;

  constructor({ reportService }) {
    this.#reports = reportService;
  }

  // GET /api/reports/:type?from=&to=&format=json|csv (Admin: all; Organizer: own events)
  report = async (req, res) => {
    const { from, to, format } = req.validatedQuery;
    const report = await this.#reports.report(req.user, req.params.type, { from, to });
    if (format === 'csv') {
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="${report.fileName()}"`);
      res.send(`\uFEFF${report.toCsv()}`); // the BOM makes Excel read UTF-8
      return;
    }
    res.json({ report: report.toJSON() });
  };
}

module.exports = ReportController;
