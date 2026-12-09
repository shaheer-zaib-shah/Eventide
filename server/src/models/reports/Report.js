// One report (SRS 3.10): a title, the dates it covers, a few headline totals
// and one or more tables. The same object is sent as JSON for the page and
// written as CSV for the export (FR-RPT-05).
class Report {
  #type;
  #title;
  #from;
  #to;
  #scope;
  #totals;
  #tables;

  /**
   * @param {{ type: string, title: string, from: string|null, to: string|null, scope: 'all'|'own',
   *   totals?: {label: string, value: number, unit?: string}[],
   *   tables: {key: string, title: string, columns: {key: string, label: string, unit?: string}[], rows: object[]}[] }} data
   */
  constructor({ type, title, from = null, to = null, scope, totals = [], tables }) {
    this.#type = type;
    this.#title = title;
    this.#from = from;
    this.#to = to;
    this.#scope = scope;
    this.#totals = totals;
    this.#tables = tables;
  }

  get type() {
    return this.#type;
  }

  get tables() {
    return this.#tables;
  }

  fileName() {
    const range = [this.#from, this.#to].filter(Boolean).join('_to_');
    return `eventide-${this.#type}${range ? `-${range}` : ''}.csv`;
  }

  // A cell that starts like a formula is prefixed with ' so a spreadsheet
  // shows it as text instead of running it (CSV injection).
  static cell(value) {
    if (value === null || value === undefined) return '';
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text) && typeof value !== 'number') text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  /** FR-RPT-05: every table, each under its title, with a header row. */
  toCsv() {
    const lines = [
      [this.#title],
      ['From', this.#from ?? 'any date', 'To', this.#to ?? 'any date', 'Scope', this.#scope === 'own' ? 'my events' : 'all events'],
      ...this.#totals.map((t) => [t.label, t.value]),
    ];
    for (const table of this.#tables) {
      lines.push([], [table.title], table.columns.map((c) => c.label), ...table.rows.map((row) => table.columns.map((c) => row[c.key])));
    }
    return `${lines.map((line) => line.map(Report.cell).join(',')).join('\r\n')}\r\n`;
  }

  toJSON() {
    return { type: this.#type, title: this.#title, from: this.#from, to: this.#to, scope: this.#scope, totals: this.#totals, tables: this.#tables };
  }
}

Report.TYPES = Object.freeze(['participation', 'venues', 'revenue', 'occupancy', 'results']);

module.exports = Report;
