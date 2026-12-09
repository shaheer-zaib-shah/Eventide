const Report = require('./Report');

const report = () =>
  new Report({
    type: 'revenue',
    title: 'Revenue',
    from: '2026-12-01',
    to: '2026-12-31',
    scope: 'own',
    totals: [{ label: 'Verified', value: 2400 }],
    tables: [{ key: 't', title: 'Per type', columns: [{ key: 'type', label: 'Type' }, { key: 'amount', label: 'Amount' }], rows: [{ type: 'registration', amount: 2400 }, { type: 'a, "b"', amount: -5 }] }],
  });

describe('Report CSV (FR-RPT-05)', () => {
  test('titles, dates, totals, then each table with a header row', () => {
    const lines = report().toCsv().trim().split('\r\n');
    expect(lines[0]).toBe('Revenue');
    expect(lines[1]).toBe('From,2026-12-01,To,2026-12-31,Scope,my events');
    expect(lines[2]).toBe('Verified,2400');
    expect(lines.slice(4)).toEqual(['Per type', 'Type,Amount', 'registration,2400', '"a, ""b""",-5']);
  });

  test('text that looks like a formula is made harmless', () => {
    expect(Report.cell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(Report.cell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(Report.cell(-5)).toBe('-5');
  });

  test('the file name carries the type and dates', () => {
    expect(report().fileName()).toBe('eventide-revenue-2026-12-01_to_2026-12-31.csv');
  });
});
