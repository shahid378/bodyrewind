// Adds one to a public total. The request is only a name, "visits" or "recaps":
// no file contents, no stats and no identifier. Hosts without the counter ignore it.

const store = (name) => { try { return globalThis[name]; } catch { return null; } };

/** @returns {Promise<{visits: number, recaps: number} | null>} the new totals */
export async function countOnce(event) {
  // A visit counts once per tab and a recap once per browser, so reloading doesn't inflate them.
  const kept = store(event === 'visits' ? 'sessionStorage' : 'localStorage');
  try {
    const seen = kept?.getItem(`counted-${event}`);
    const response = await fetch(seen ? '/api/count' : `/api/count/${event}`, seen ? {} : { method: 'POST' });
    if (!response.ok) return null;
    const totals = await response.json();
    kept?.setItem(`counted-${event}`, '1');
    return Number.isInteger(totals?.recaps) ? totals : null;
  } catch { return null; }
}
