// Request shapes for Module 5 (judging). Marks arrive as { [criterionId]: mark };
// ScoreSheet checks each against its criterion and names it in the error.
const { z } = require('zod');

const id = (what) => z.coerce.number({ message: `must be a ${what} ID` }).int(`must be a ${what} ID`).positive(`must be a ${what} ID`);

const roundParams = z.object({ id: id('round') });
const eventParams = z.object({ id: id('event') });
const registrationParams = z.object({ id: id('registration') });
const roundJudgeParams = z.object({ id: id('round'), judgeId: id('judge') });
const roundEntryParams = z.object({ id: id('round'), registrationId: id('registration') });

const assignBody = z.strictObject({ judgeId: id('judge') });

const scoresBody = z.strictObject({
  marks: z.record(z.string().regex(/^\d+$/, 'keys must be criterion IDs'), z.union([z.number(), z.string()]), { message: 'must list a mark per criterion' }),
  feedback: z.string({ message: 'must be text' }).max(1000, 'must be at most 1000 characters').optional().default(''),
});

module.exports = { roundParams, eventParams, registrationParams, roundJudgeParams, roundEntryParams, assignBody, scoresBody };
