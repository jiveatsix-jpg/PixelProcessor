// ── Anomaly Logging ────────────────────────────────────────────────────────────
// Fire-and-forget persistence of perf/error anomalies to <app log dir>/anomalies.log
// via the `log_anomaly` Rust command, so they survive a renderer hang or crash —
// unlike console.* alone, which tauri-plugin-log only captures in debug builds.

export function logAnomaly(message) {
    const line = `[${new Date().toISOString()}] ${message}`;
    console.warn('[anomaly]', message);

    if (!window.__TAURI__) return; // plain browser dev mode — nothing to persist to
    window.__TAURI__.core.invoke('log_anomaly', { message: line }).catch(() => {
        // best-effort; a logging failure must never affect the editor itself
    });
}
