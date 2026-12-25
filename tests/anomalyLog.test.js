// ── Anomaly Log Tests ─────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { logAnomaly } from '/js/utils/anomalyLog.js';

describe('logAnomaly', () => {
    beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
    afterEach(() => {
        delete window.__TAURI__;
        vi.restoreAllMocks();
    });

    it('should only warn on the console outside Tauri', () => {
        expect(() => logAnomaly('slow')).not.toThrow();
        expect(console.warn).toHaveBeenCalledWith('[anomaly]', 'slow');
    });

    it('should send a timestamped line to the Rust command', () => {
        const invoke = vi.fn(() => Promise.resolve());
        window.__TAURI__ = { core: { invoke } };

        logAnomaly('slow');

        expect(invoke).toHaveBeenCalledWith('log_anomaly', {
            message: expect.stringMatching(/^\[\d{4}-\d{2}-\d{2}T[\d:.]+Z\] slow$/),
        });
    });

    it('should swallow a failed write', async () => {
        const failure = Promise.reject(new Error('disk full'));
        const catchSpy = vi.spyOn(failure, 'catch');
        window.__TAURI__ = { core: { invoke: () => failure } };

        logAnomaly('slow');

        await expect(catchSpy.mock.results[0].value).resolves.toBeUndefined();
    });
});
