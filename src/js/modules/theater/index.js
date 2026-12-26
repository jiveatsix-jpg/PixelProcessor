// ── Theater Mode ──────────────────────────────────────────────────────────────
// Optional help for writing plays, switched on per document: script styling,
// speaker autocomplete, and a panel with characters, settings and scenes.

import { setLineDecorator } from '../pageMode.js';
import { decoratePages, initStyleLeakGuard } from './lines.js';
import { closeSuggestions, initAutocomplete } from './autocomplete.js';
import { initPanel, onDocumentChanged, onTabLoaded } from './panel.js';
import { subscribe } from '../../state.js';

/** Must run before the first document is rendered, so it gets its styling. */
export function initTheater() {
    const container = document.getElementById('editor-container');
    setLineDecorator(decoratePages);
    initStyleLeakGuard(container);
    initAutocomplete(container);
    initPanel();

    subscribe('activeTabLoaded', () => {
        closeSuggestions();
        onTabLoaded();
    });
    subscribe('documents', onDocumentChanged);
}
