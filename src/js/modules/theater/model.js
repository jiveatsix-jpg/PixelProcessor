// ── Theater Model ─────────────────────────────────────────────────────────────
// Shape and rules of a document's optional `theater` data. No DOM, no storage.
//   { enabled, characters: [card], settings: [card] }
//   card = { id, name, description, notes }

import { genId } from '../../utils/id.js';
import { nameKey, isValidSpeaker } from './parser.js';

export const CARD_KINDS = ['characters', 'settings'];

export function createTheater() {
    return { enabled: false, characters: [], settings: [] };
}

const _text = (value) => (typeof value === 'string' ? value : '');
const _cleanName = (value) => _text(value).normalize('NFC').replace(/\s+/g, ' ').trim();

function _sanitizeCards(raw) {
    const ids = new Set();
    const names = new Set();
    const cards = [];
    for (const item of Array.isArray(raw) ? raw : []) {
        const name = _cleanName(item?.name);
        const key = nameKey(name);
        if (!key || names.has(key)) continue;
        const id = typeof item.id === 'string' && item.id && !ids.has(item.id) ? item.id : genId();
        ids.add(id);
        names.add(key);
        cards.push({ id, name, description: _text(item.description), notes: _text(item.notes) });
    }
    return cards;
}

/** Clean data from a file or storage. Returns null when there is none. */
export function sanitizeTheater(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return {
        enabled: raw.enabled === true,
        characters: _sanitizeCards(raw.characters),
        settings: _sanitizeCards(raw.settings),
    };
}

/** Error code for a card name, or null if it can be used. */
export function validateName(theater, kind, name, ownId = null) {
    const clean = _cleanName(name);
    if (!clean) return 'empty';
    if (kind === 'characters' && !isValidSpeaker(clean)) return 'invalid';
    const key = nameKey(clean);
    if (theater[kind].some(card => card.id !== ownId && nameKey(card.name) === key)) return 'duplicate';
    return null;
}

/** Add a card. Returns { card } or { error }. */
export function addCard(theater, kind, name) {
    const error = validateName(theater, kind, name);
    if (error) return { error };
    const card = { id: genId(), name: _cleanName(name), description: '', notes: '' };
    theater[kind].push(card);
    return { card };
}

/** Rename a card. Returns { card, previous } or { error }. */
export function renameCard(theater, kind, id, name) {
    const card = theater[kind].find(c => c.id === id);
    if (!card) return { error: 'missing' };
    const error = validateName(theater, kind, name, id);
    if (error) return { error };
    const previous = card.name;
    card.name = _cleanName(name);
    return { card, previous };
}

export function removeCard(theater, kind, id) {
    theater[kind] = theater[kind].filter(card => card.id !== id);
}
