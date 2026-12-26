// ── Theater Parser Tests ──────────────────────────────────────────────────────
import { describe, it, expect } from 'vitest';
import { analyzeScript, classifyLine, isValidSpeaker, nameKey, scenesMentioning } from '/js/modules/theater/parser.js';

const type = (text) => classifyLine(text).type;

describe('classifyLine', () => {
    it.each([
        'ACTO I', 'Acto II', 'ACTO PRIMERO', 'Escena 1', 'ESCENA 3. La cocina', 'Escena 2: De noche', 'Escena primera',
        'CUADRO ÚNICO', 'Prólogo', 'PRÓLOGO', 'prologo', 'EPÍLOGO — Diez años después', 'Escena: La cocina',
        'ESCENA EN EL JARDÍN', '  Acto I, escena 2',
    ])('should read "%s" as a heading', (text) => {
        expect(type(text)).toBe('heading');
    });

    it.each([
        'Escena que recuerdo muy bien', 'Acto seguido, sale.', 'Escenario vacío', 'Actores en fila', 'ACTOR principal',
        'Escena primera que vi', 'Escena vi', 'Cuadro, dijo ella', 'Prólogo de una vida', 'La ESCENA 1',
    ])('should not read "%s" as a heading', (text) => {
        expect(type(text)).not.toBe('heading');
    });

    it.each([
        ['MARÍA.— (Bajito.) No abras.', 'MARÍA'],
        ['MARÍA.- Hola', 'MARÍA'],
        ['MARÍA.– Hola', 'MARÍA'],
        ['DON ÍÑIGO.—Hola', 'DON ÍÑIGO'],
        ['SOLDADO 1.— ¡Alto!', 'SOLDADO 1'],
        ['SR. PÉREZ.— Pase.', 'SR. PÉREZ'],
        ['MARÍA (Bajito).— No abras.', 'MARÍA'],
        ['  ANA.—', 'ANA'],
    ])('should read the speaker of "%s"', (text, name) => {
        const info = classifyLine(text);
        expect(info).toMatchObject({ type: 'speech', name });
        expect(text.slice(info.start, info.end)).toBe(name);
    });

    it.each(['María.— Hola', 'HOLA. - Dijo', 'Dijo MARÍA.— Hola', 'MARÍA: Hola', '—No abras.'])('should leave "%s" as plain text', (text) => {
        expect(type(text)).toBe('text');
    });

    it('should tell directions and empty lines apart', () => {
        expect(type('(Se apaga la luz.)')).toBe('direction');
        expect(type(' \u00a0 ')).toBe('empty');
    });
});

describe('names', () => {
    it('should ignore case, accents and extra spaces but not Ñ', () => {
        expect(nameKey(' maría  josé ')).toBe(nameKey('MARIA JOSE'));
        expect(nameKey('Peña')).not.toBe(nameKey('Pena'));
        expect(nameKey('Pen\u0303a')).toBe(nameKey('PEÑA'));
    });

    it('should accept only names the parser would recognise', () => {
        expect(isValidSpeaker('Doña Inés')).toBe(true);
        for (const bad of ['', '1 soldado', 'Ana (la vieja)', 'x'.repeat(41)]) expect(isValidSpeaker(bad)).toBe(false);
    });
});

describe('analyzeScript', () => {
    const { scenes, speakers } = analyzeScript([
        'ANA.— Antes de todo.',
        'ESCENA 1. La cocina', '(Suena el mar.)', 'MARÍA.— Hola. (Mira el patio.)', 'MARIA.— ¿Hay alguien?', 'ANA.— Yo.',
        'ESCENA 2', 'ANA.— La cocinada.',
    ]);

    it('should count speeches and scenes per speaker', () => {
        expect(speakers.get(nameKey('María'))).toEqual({ name: 'MARÍA', speeches: 2, scenes: 1 });
        expect(speakers.get('ANA')).toEqual({ name: 'ANA', speeches: 3, scenes: 2 });
    });

    it('should list scenes in order with who speaks in each', () => {
        expect(scenes.map(s => [s.line, s.title, [...s.speakers.values()]])).toEqual([
            [1, 'ESCENA 1. La cocina', ['MARÍA', 'ANA']],
            [6, 'ESCENA 2', ['ANA']],
        ]);
    });

    it('should tell which act a scene belongs to', () => {
        const acts = analyzeScript(['Prólogo', 'ACTO I', 'Escena 1', 'ACTO II', 'Escena 1']).scenes.map(s => s.act);
        expect(acts).toEqual([null, null, 'ACTO I', null, 'ACTO II']);
    });

    it('should find settings in headings and directions, as whole words', () => {
        const titles = (name) => scenesMentioning(name, scenes).map(s => s.title);
        expect(titles('la Cocina')).toEqual(['ESCENA 1. La cocina']);
        expect(titles('Mar')).toEqual(['ESCENA 1. La cocina']);
        expect(titles('patio')).toEqual(['ESCENA 1. La cocina']);
        expect(titles('alguien')).toEqual([]);
        expect(titles('—')).toEqual([]);
    });
});
