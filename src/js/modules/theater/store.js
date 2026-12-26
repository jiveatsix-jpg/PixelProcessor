// ── Theater Store ─────────────────────────────────────────────────────────────
// Access to the active document's theater data, with the app's usual autosave.

import { state, saveDocumentsToStorage } from '../../state.js';
import { debounce } from '../../utils/debounce.js';
import { createTheater } from './model.js';

// Closing the app flushes pending changes: see `beforeunload` in tabs.js.
export const saveSoon = debounce(() => saveDocumentsToStorage(), 800);

/** The active document if it is a text document, or null (grid sheets). */
export function activeTextDocument() {
    const doc = state.documents.find(d => d.id === state.activeTabId);
    return doc && doc.type !== 'grid' ? doc : null;
}

export function activeTheater() {
    return activeTextDocument()?.theater || null;
}

export function isTheaterOn() {
    return activeTheater()?.enabled === true;
}

export function setTheaterEnabled(enabled) {
    const doc = activeTextDocument();
    if (!doc) return;
    if (!doc.theater) doc.theater = createTheater();
    doc.theater.enabled = enabled;
    saveDocumentsToStorage();
}
