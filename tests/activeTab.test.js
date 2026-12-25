// ── Active Tab Persistence Tests ──────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Rendering needs real browser layout; these tests only cover tab bookkeeping.
vi.mock('/js/modules/pageMode.js', () => ({ renderPages: vi.fn() }));
vi.mock('/js/modules/grid/index.js', () => ({ renderGrid: vi.fn() }));

import { LS_KEYS } from '/js/config.js';
import { state, loadStateFromStorage, saveDocumentsToStorage } from '/js/state.js';
import { initTabs, newDocument } from '/js/modules/tabs.js';

const savedId = () => localStorage.getItem(LS_KEYS.ACTIVE_TAB_ID);
const tab = (id) => document.querySelector(`.tab[data-id="${id}"]`);

describe('Active tab persistence', () => {
    beforeEach(() => {
        localStorage.clear();
        state.documents = ['a', 'b', 'c'].map(id => ({ id, title: id, type: 'word', content: '<p></p>' }));
        state.activeTabId = 'a';
        saveDocumentsToStorage();
        document.body.innerHTML = `
            <div id="tabs-bar"></div>
            <div id="editor-container"><div id="editor"></div></div>
            <div id="grid-area"></div>`;
        initTabs(document.getElementById('editor'));
    });

    it('should reopen on the tab that was active', () => {
        tab('b').click();
        expect(savedId()).toBe('b');

        state.activeTabId = null;
        loadStateFromStorage();
        expect(state.activeTabId).toBe('b');
    });

    it('should remember a newly created document', () => {
        newDocument();
        expect(state.documents).toHaveLength(4);
        expect(savedId()).toBe(state.documents[3].id);
    });

    it('should remember the fallback tab when the active one is closed', () => {
        tab('a').querySelector('.tab-close').click();
        expect(state.activeTabId).toBe('c');
        expect(savedId()).toBe('c');
    });

    it('should keep the active tab when another one is closed', () => {
        tab('c').querySelector('.tab-close').click();
        expect(savedId()).toBe('a');
    });

    it('should fall back to the first document when the saved id no longer exists', () => {
        localStorage.setItem(LS_KEYS.ACTIVE_TAB_ID, 'deleted');
        loadStateFromStorage();
        expect(state.activeTabId).toBe('a');
    });

    it('should fall back to the first document when no id was saved', () => {
        localStorage.removeItem(LS_KEYS.ACTIVE_TAB_ID);
        loadStateFromStorage();
        expect(state.activeTabId).toBe('a');
    });
});
