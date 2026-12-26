// ── Startup Tests ─────────────────────────────────────────────────────────────
import { describe, it, expect } from 'vitest';
import { state, loadStateFromStorage, saveDocumentsToStorage } from '/js/state.js';
import { initPageMode } from '/js/modules/pageMode.js';
import { initTabs } from '/js/modules/tabs.js';

describe('Startup', () => {
    it('should reopen the active document with its text intact', () => {
        document.body.innerHTML = `
            <div id="tabs-bar"></div>
            <div id="editor-container"><div id="editor"><p>Start typing...</p></div></div>
            <div id="grid-area"></div>`;
        const editor = document.getElementById('editor');
        state.documents = [{ id: 'a', title: 'A', type: 'word', content: 'uno\ndos' }];
        state.activeTabId = 'a';
        saveDocumentsToStorage();

        loadStateFromStorage();
        initPageMode(editor);
        initTabs(editor);

        expect(state.documents[0].content).toBe('uno\ndos');
        expect(Array.from(document.querySelectorAll('.editor-line')).map(el => el.textContent)).toEqual(['uno', 'dos']);
    });
});
