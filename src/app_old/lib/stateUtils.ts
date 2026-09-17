// Helpers to extract server history and compute which workspace keys need running

export function getHistoryArray(data: any): any[] {
  if (Array.isArray(data?.state?.history)) return data.state.history;
  if (Array.isArray(data?.payload?.inspector?.history)) return data.payload.inspector.history;
  if (Array.isArray(data?.payload?.history)) return data.payload.history;
  return [];
}

export function buildHistoryMapShort(data: any, group?: string): Map<string, any> {
  const histPrefix = group ? `${group}/` : '';
  const historyArr = getHistoryArray(data);
  const map = new Map<string, any>();
  for (let i = historyArr.length - 1; i >= 0; i--) {
    const raw = historyArr[i];
    const rawName = typeof raw === 'string' ? raw : raw?.name || raw;
    if (!rawName) continue;
    let short = rawName as string;
    if (histPrefix && typeof rawName === 'string' && rawName.startsWith(histPrefix)) short = (rawName as string).slice(histPrefix.length);
    else if (typeof rawName === 'string' && (rawName as string).indexOf('/') !== -1) short = (rawName as string).split('/').pop() as string;
    if (!map.has(short)) map.set(short, raw);
  }
  return map;
}

export function selectKeysByHistory(config: Record<string, any>, historyMapShort: Map<string, any>): Set<string> {
  const selected = new Set<string>();
  const keys = Object.keys(config || {});
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const histEntry = historyMapShort.get(key);
    const currentIn = config[key];

    if (!histEntry) {
      // No history for this key -> select it
      selected.add(key);
      continue;
    }

    if (typeof histEntry === 'string') {
      // History contains just a name => server already ran this key -> do not select
      continue;
    }

    const histIn = histEntry?.payload?.in ?? null;
    if (histIn === null || histIn === undefined) {
      // No 'in' to compare, assume already executed -> do not select
      continue;
    }

    const isEqual = JSON.stringify(histIn) === JSON.stringify(currentIn);
    if (!isEqual) selected.add(key);
  }
  return selected;
}

export default {
  getHistoryArray,
  buildHistoryMapShort,
  selectKeysByHistory
};
