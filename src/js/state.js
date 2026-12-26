// ── Application State (Reactive Observer Pattern) ─────────────────────────────
// Single source of truth with pub/sub for state changes.
// Modules subscribe to specific keys and are notified on change.

import { DEFAULT_PALETTE, DEFAULT_PUNCT_CHARS, DEFAULT_PAGE_SIZE, LS_KEYS } from './config.js';
import { sanitizeTheater } from './modules/theater/model.js';
import { genId } from './utils/id.js';

export { genId };

const _listeners = new Map(); // key → Set<callback>

const _state = {
    documents   : [],
    activeTabId : null,
    isPagedMode : true,
    currentPalette: [...DEFAULT_PALETTE],
    punctChars    : DEFAULT_PUNCT_CHARS,
    pageSize      : DEFAULT_PAGE_SIZE,
};

/** Get a shallow clone of state (read-only snapshot). */
export function getState() { return { ..._state }; }

/** Get a specific state property. */
export function get(key) { return _state[key]; }

/** Set a state property and notify listeners. */
export function set(key, value) {
    const prev = _state[key];
    _state[key] = value;
    _notify(key, value, prev);
}

/** Mutate a nested property (e.g. push to documents array). */
export function mutate(key, fn) {
    fn(_state[key]);
    _notify(key, _state[key], null);
}

/** Subscribe to changes on a specific state key. */
export function subscribe(key, callback) {
    if (!_listeners.has(key)) {
        _listeners.set(key, new Set());
    }
    _listeners.get(key).add(callback);

    // Return unsubscribe function
    return () => {
        _listeners.get(key)?.delete(callback);
    };
}

/** Announce that the active tab has just been rendered. */
export function notifyActiveTabLoaded() {
    _notify('activeTabLoaded', _state.activeTabId, null);
}

/** Notify all listeners for a key. */
function _notify(key, value, prev) {
    _listeners.get(key)?.forEach(cb => cb(value, prev));
}

// ── Persistence helpers ───────────────────────────────────────────────────────

export function loadStateFromStorage() {
    // Documents
    try {
        const raw = localStorage.getItem(LS_KEYS.DOCUMENTS);
        if (raw) {
            const parsed = JSON.parse(raw);
            _state.documents = Array.isArray(parsed) ? parsed : [];
        }
    } catch { _state.documents = []; }

    // Legacy migration
    const legacy = localStorage.getItem(LS_KEYS.OLD_CONTENT);
    if (legacy && _state.documents.length === 0) {
        _state.documents = [{ id: genId(), title: 'Document 1', content: legacy }];
        localStorage.removeItem(LS_KEYS.OLD_CONTENT);
    }

    if (_state.documents.length === 0) {
        _state.documents = [{ id: genId(), title: 'Document 1', type: 'word', content: '<p></p>' }];
    }

    // Ensure legacy docs get a type
    _state.documents.forEach(d => {
        if (!d.type) d.type = 'word';
        if (d.theater !== undefined) {
            const theater = sanitizeTheater(d.theater);
            if (theater) d.theater = theater;
            else delete d.theater;
        }
        if (d.type === 'grid' && d.grid && !d.grid.fontFamily) {
            d.grid.fontFamily = "'Press Start 2P', monospace";
        }
    });

    _state.activeTabId = _state.documents[0].id;
    try {
        const savedActiveId = localStorage.getItem(LS_KEYS.ACTIVE_TAB_ID);
        if (savedActiveId && _state.documents.some(d => d.id === savedActiveId)) {
            _state.activeTabId = savedActiveId;
        }
    } catch { /* keep default (first document) */ }

    // Palette
    try {
        const pal = localStorage.getItem(LS_KEYS.PALETTE);
        if (pal) _state.currentPalette = JSON.parse(pal);
    } catch { /* keep default */ }

    // Punctuation-color character set
    try {
        const chars = localStorage.getItem(LS_KEYS.PUNCT_CHARS);
        if (chars) _state.punctChars = chars;
    } catch { /* keep default */ }

    // Page size (Letter/A4/...)
    try {
        const size = localStorage.getItem(LS_KEYS.PAGE_SIZE);
        if (size) _state.pageSize = size;
    } catch { /* keep default */ }

    _state.isPagedMode = true;
    _notify('all', _state, null);
}

export function saveDocumentsToStorage() {
    try {
        localStorage.setItem(LS_KEYS.DOCUMENTS, JSON.stringify(_state.documents));
    } catch (e) {
        console.error('Failed to save documents:', e);
        alert('No se pudo guardar el documento (almacenamiento lleno o no disponible). Si tienes imágenes grandes, prueba a reducirlas o eliminarlas.');
    }
}

export function savePaletteToStorage() {
    try {
        localStorage.setItem(LS_KEYS.PALETTE, JSON.stringify(_state.currentPalette));
    } catch (e) {
        console.error('Failed to save palette:', e);
    }
}

export function savePunctCharsToStorage() {
    try {
        localStorage.setItem(LS_KEYS.PUNCT_CHARS, _state.punctChars);
    } catch (e) {
        console.error('Failed to save punctuation character set:', e);
    }
}

export function saveActiveTabIdToStorage() {
    try {
        localStorage.setItem(LS_KEYS.ACTIVE_TAB_ID, _state.activeTabId);
    } catch (e) {
        console.error('Failed to save active tab id:', e);
    }
}

export function savePageSizeToStorage() {
    try {
        localStorage.setItem(LS_KEYS.PAGE_SIZE, _state.pageSize);
    } catch (e) {
        console.error('Failed to save page size:', e);
    }
}

// ── Saved Palettes (named) ──────────────────────────────────────────────────

/** Load all named palettes from storage. Returns { name: ['#hex', ...] } */
export function loadSavedPalettes() {
    try {
        const raw = localStorage.getItem(LS_KEYS.SAVED_PALETTES);
        return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
}

/** Save a named palette (upsert). */
export function savePalette(name, colors) {
    const palettes = loadSavedPalettes();
    palettes[name] = [...colors];
    try {
        localStorage.setItem(LS_KEYS.SAVED_PALETTES, JSON.stringify(palettes));
    } catch (e) {
        console.error('Failed to save named palette:', e);
    }
}

/** Delete a named palette. */
export function deleteSavedPalette(name) {
    const palettes = loadSavedPalettes();
    delete palettes[name];
    try {
        localStorage.setItem(LS_KEYS.SAVED_PALETTES, JSON.stringify(palettes));
    } catch (e) {
        console.error('Failed to delete named palette:', e);
    }
}

// ── Content sync ──────────────────────────────────────────────────────────────

let _rawTextGetter = null;
export function registerRawTextGetter(fn) { _rawTextGetter = fn; }

export function syncActiveTabContent(editor) {
    const doc = _state.documents.find(d => d.id === _state.activeTabId);
    if (!doc) return;

    if (doc.type === 'grid') {
        // Grid content is synced directly by the grid module
        return;
    }

    if (_state.isPagedMode && _rawTextGetter) {
        doc.content = _rawTextGetter();
    } else {
        doc.content = editor.innerHTML;
    }
    _notify('documents', _state.documents, null);
}

// ── Backwards compatibility: export state object for modules that read directly ─
// Modules can still read `state.documents` directly, but mutations should
// go through `set()` / `mutate()` for reactivity.
export { _state as state };
