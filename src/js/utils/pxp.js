// ── .pxp File Format ──────────────────────────────────────────────────────────
// { title, content, theater? } — `theater` is only written when the document
// has it, so files from other documents are unchanged and older ones still open.

import { sanitizeTheater } from '../modules/theater/model.js';

export function serializePxp(doc, content) {
    const data = { title: doc.title, content };
    if (doc.theater) data.theater = doc.theater;
    return JSON.stringify(data);
}

/** Returns null for JSON that isn't a document; throws on invalid JSON. */
export function parsePxp(json) {
    const data = JSON.parse(json);
    if (!data || !data.title || data.content === undefined) return null;
    return { title: data.title, content: data.content, theater: sanitizeTheater(data.theater) };
}
