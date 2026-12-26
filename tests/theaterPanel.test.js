// ── Theater Panel Tests ───────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { state } from '/js/state.js';
import { initPageMode } from '/js/modules/pageMode.js';
import { initTabs, loadActiveTab } from '/js/modules/tabs.js';
import { initTheater } from '/js/modules/theater/index.js';

const $ = (sel) => document.querySelector(sel);
const button = (label) => Array.from(document.querySelectorAll('#theater-panel button')).find(b => b.textContent === label);
const cards = () => Array.from(document.querySelectorAll('#theater-panel .theater-card')).map(li => li.textContent);
const add = (name) => {
    $('[data-key="add"]').value = name;
    $('.theater-add').dispatchEvent(new Event('submit', { cancelable: true }));
};
const theater = () => state.documents[0].theater;

const SCRIPT = 'ESCENA 1. La cocina\nMARÍA.— Hola.\n(Pausa.)\nPEDRO.— Adiós.\nMARÍA.— <b>Ya</b>.';

// The panel remembers its section from one document to the next.
const enable = () => { $('#theater-switch').click(); button('Personajes').click(); };

describe('Theater panel', () => {
    beforeAll(() => {
        globalThis.CSS ??= {};
        CSS.escape ??= (value) => value;
        window.scrollTo = () => {};
        document.body.innerHTML = `
            <button id="btn-theater"></button><div id="tabs-bar"></div>
            <div id="editor-container"><div id="editor"></div></div>
            <div id="grid-area"><table><thead><tr id="grid-header-row"></tr></thead><tbody id="grid-body"></tbody></table></div>
            <aside id="theater-panel"></aside>`;
        state.documents = [{ id: 'w', title: 'Obra', type: 'word', content: SCRIPT }];
        state.activeTabId = 'w';
        initTheater();
        initPageMode($('#editor'));
        initTabs($('#editor'));
    });

    beforeEach(() => {
        vi.useFakeTimers();
        state.documents = [{ id: 'w', title: 'Obra', type: 'word', content: SCRIPT }];
        state.activeTabId = 'w';
        loadActiveTab();
        if ($('#btn-theater').getAttribute('aria-expanded') !== 'true') $('#btn-theater').click();
    });
    afterEach(() => { vi.useRealTimers(); });

    it('should do nothing to a document until it is switched on', () => {
        expect(theater()).toBeUndefined();
        expect($('.theater-heading')).toBeNull();
        expect($('.theater-tabs')).toBeNull();
    });

    it('should style lines without changing the saved text', () => {
        $('#theater-switch').click();
        const classes = Array.from(document.querySelectorAll('.editor-line')).map(el => el.classList[1]);
        expect(classes).toEqual(['theater-heading', 'theater-speech', 'theater-direction', 'theater-speech', 'theater-speech']);
        expect(state.documents[0].content).toBe(SCRIPT);

        $('#theater-switch').click();
        expect($('[class*="theater-heading"], .theater-speech, .theater-direction')).toBeNull();
        expect(theater().enabled).toBe(false);
    });

    it('should turn a detected speaker into a card', () => {
        enable();
        expect(cards()).toEqual(['MARÍA2 intervencionesAñadir ficha', 'PEDRO1 intervenciónAñadir ficha']);
        button('Añadir ficha').click();
        expect(theater().characters.map(c => c.name)).toEqual(['MARÍA']);
        expect($('.theater-meta').textContent).toBe('2 intervenciones · 1 escena');
    });

    it('should show names as text, never as markup', () => {
        enable();
        button('Escenarios').click();
        add('<img src=x onerror=alert(1)>');
        expect($('#theater-panel img')).toBeNull();
        expect($('.theater-card-title').textContent).toBe('<img src=x onerror=alert(1)>');
    });

    it('should explain rejected names and keep what was typed', () => {
        enable();
        add('Ana');
        add('ANA');
        expect($('.theater-error').textContent).toMatch('Ya existe');
        expect($('[data-key="add"]').value).toBe('ANA');
        expect(theater().characters).toHaveLength(1);
    });

    it('should delete only after confirming', () => {
        enable();
        add('Ana');
        button('Eliminar').click();
        expect(theater().characters).toHaveLength(1);
        button('Cancelar').click();
        button('Eliminar').click();
        button('Sí, eliminar').click();
        expect(theater().characters).toHaveLength(0);
    });

    it('should offer to rename the speaker labels in the text', () => {
        enable();
        button('Añadir ficha').click();
        const input = $('[data-key^="name-"]');
        input.value = 'Marta';
        input.dispatchEvent(new Event('change'));
        vi.advanceTimersByTime(1);
        expect($('.theater-confirm').textContent).toContain('¿Cambiar también «MARÍA» por «MARTA» en 2 intervenciones del texto?');
        button('Solo la ficha').click();
        expect($('.theater-confirm')).toBeNull();
        expect(theater().characters[0].name).toBe('Marta');
    });

    it('should index the scenes', () => {
        enable();
        button('Escenas').click();
        expect(cards()).toEqual(['ESCENA 1. La cocinaMARÍA, PEDRO']);
    });

    it('should not be available in grid sheets', () => {
        state.documents.push({ id: 'g', title: 'Hoja', type: 'grid', grid: { headers: ['A'], rows: [['']], columns: [{ type: 'text' }] } });
        state.activeTabId = 'g';
        loadActiveTab();
        expect($('#btn-theater').disabled).toBe(true);
        expect($('#theater-panel').classList.contains('hidden')).toBe(true);
    });
});
