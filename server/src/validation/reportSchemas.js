// Request shapes for Module 9 reports (FR-RPT-05: date filters and CSV).
const { z } = require('zod');
const Report = require('../models/reports/Report');

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)').refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), 'must be a real date');

const typeParams = z.object({ type: z.enum(Report.TYPES, { message: `must be one of ${Report.TYPES.join(', ')}` }) });

const reportQuery = z.object({
  from: date.optional(),
  to: date.optional(),
  format: z.enum(['json', 'csv'], { message: 'must be json or csv' }).optional(),
});

module.exports = { typeParams, reportQuery };
