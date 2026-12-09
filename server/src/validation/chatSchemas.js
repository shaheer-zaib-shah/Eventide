// Request shapes for Module 6 (event chat). Message length is checked by
// ChatMessage.cleanBody after trimming, so its message is the same everywhere.
const { z } = require('zod');

const id = (what) => z.coerce.number({ message: `must be a ${what} ID` }).int(`must be a ${what} ID`).positive(`must be a ${what} ID`);

const eventParams = z.object({ id: id('event') });
const messageParams = z.object({ messageId: id('message') });
const pageQuery = z.object({ before: id('message').optional() });
const sendBody = z.strictObject({ body: z.string({ message: 'must be text' }) });

module.exports = { eventParams, messageParams, pageQuery, sendBody };
