// ── Theater Data Tests: cards, sanitising, suggestions and persistence ────────
import { describe, it, expect, beforeEach } from 'vitest';
import { addCard, createTheater, removeCard, renameCard, sanitizeTheater } from '/js/modules/theater/model.js';
import { knownSpeakers, matchSpeakers, nextSpeaker } from '/js/modules/theater/suggestions.js';
import { parsePxp, serializePxp } from '/js/utils/pxp.js';
import { state, loadStateFromStorage, saveDocumentsToStorage } from '/js/state.js';

describe('Theater cards', () => {
    let theater;
    beforeEach(() => { theater = createTheater(); });

    it('should add, rename and remove', () => {
        const { card } = addCard(theater, 'characters', '  Doña   Inés ');
        expect(card).toMatchObject({ name: 'Doña Inés', description: '', notes: '' });
        expect(renameCard(theater, 'characters', card.id, 'Inés')).toEqual({ card, previous: 'Doña Inés' });
        removeCard(theater, 'characters', card.id);
        expect(theater.characters).toEqual([]);
    });

    it('should reject empty, duplicate and unusable names', () => {
        const { card } = addCard(theater, 'characters', 'María');
        addCard(theater, 'characters', 'Ana');
        expect(addCard(theater, 'characters', ' ')).toEqual({ error: 'empty' });
        expect(addCard(theater, 'characters', 'MARIA')).toEqual({ error: 'duplicate' });
        expect(addCard(theater, 'characters', '¿Quién?')).toEqual({ error: 'invalid' });
        expect(renameCard(theater, 'characters', card.id, 'ana')).toEqual({ error: 'duplicate' });
        expect(renameCard(theater, 'characters', card.id, 'Maria').error).toBeUndefined();
        expect(theater.characters).toHaveLength(2);
    });

    it('should allow any text in setting names', () => {
        expect(addCard(theater, 'settings', '¿Dónde? (un sueño)').card).toBeTruthy();
    });
});

describe('sanitizeTheater', () => {
    it.each([undefined, null, 'x', 3, []])('should treat %s as no data', (raw) => {
        expect(sanitizeTheater(raw)).toBeNull();
    });

    it('should keep what is usable and drop the rest', () => {
        const clean = sanitizeTheater({
            enabled: 'yes', extra: 1, settings: 'no',
            characters: [null, 5, { name: ' ' }, { id: 'a', name: ' Ana ', notes: 7 }, { id: 'a', name: 'Luis' }, { id: 'b', name: 'ANA' }],
        });
        expect(clean).toMatchObject({ enabled: false, settings: [] });
        expect(clean).not.toHaveProperty('extra');
        expect(clean.characters.map(c => c.name)).toEqual(['Ana', 'Luis']);
        expect(clean.characters[0]).toEqual({ id: 'a', name: 'Ana', description: '', notes: '' });
        expect(clean.characters[1].id).not.toBe('a');
    });
});

describe('Suggestions', () => {
    const lines = ['MARÍA.— Hola.', 'PEDRO.— Hola.', '(Pausa.)', 'MARÍA.— Adiós.'];

    it('should merge cards and names found in the text', () => {
        expect(knownSpeakers([{ name: 'Maria' }, { name: 'Marta' }, { name: '¿?' }], lines)).toEqual(['MARIA', 'MARTA', 'PEDRO']);
    });

    it('should match prefixes without minding accents or case', () => {
        const names = ['MARÍA', 'MARTA', 'DON JUAN', 'ÑACO'];
        expect(matchSpeakers('mari', names)).toEqual(['MARÍA']);
        expect(matchSpeakers('MÁR', names)).toEqual(['MARÍA', 'MARTA']);
        expect(matchSpeakers('don j', names)).toEqual(['DON JUAN']);
        expect(matchSpeakers('n', names)).toEqual(['ÑACO']);
        for (const typed of ['', ' ', '(mar', '¿mar', 'mar,', 'maría dijo']) expect(matchSpeakers(typed, names)).toEqual([]);
    });

    it('should give the turn back to the previous speaker', () => {
        expect(nextSpeaker(lines)).toBe('PEDRO');
        expect(nextSpeaker(lines.slice(0, 2))).toBe('MARÍA');
        expect(nextSpeaker(['ANA.— Uno.', 'ANA.— Dos.'])).toBeNull();
        expect(nextSpeaker([])).toBeNull();
    });
});

describe('Theater persistence', () => {
    const theater = { enabled: true, characters: [{ id: 'a', name: 'Ana', description: 'd', notes: 'n\nm' }], settings: [] };

    it('should round-trip through .pxp', () => {
        const file = serializePxp({ title: 'Obra', theater }, 'ANA.— Hola');
        expect(parsePxp(file)).toEqual({ title: 'Obra', content: 'ANA.— Hola', theater });
    });

    it('should leave files of other documents as they were', () => {
        expect(serializePxp({ title: 'T' }, 'x')).toBe('{"title":"T","content":"x"}');
        expect(parsePxp('{"title":"T","content":""}')).toEqual({ title: 'T', content: '', theater: null });
        expect(parsePxp('{"title":"T"}')).toBeNull();
        expect(parsePxp('null')).toBeNull();
    });

    it('should survive a restart and clean up damaged data', () => {
        localStorage.clear();
        state.documents = [
            { id: '1', title: 'a', type: 'word', content: '', theater },
            { id: '2', title: 'b', type: 'word', content: '', theater: 'broken' },
            { id: '3', title: 'c', type: 'word', content: '' },
        ];
        saveDocumentsToStorage();
        loadStateFromStorage();
        expect(state.documents[0].theater).toEqual(theater);
        expect(state.documents[1]).not.toHaveProperty('theater');
        expect(state.documents[2]).not.toHaveProperty('theater');
    });
});
