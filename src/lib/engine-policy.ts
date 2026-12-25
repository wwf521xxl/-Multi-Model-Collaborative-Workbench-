export function preferenceSort<T extends { id: string }>(engines: T[], preference: string[]): T[] {
  return [...engines].sort((a, b) => {
    const ai = preference.indexOf(a.id);
    const bi = preference.indexOf(b.id);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
}

function chooseVendorDiverse<T extends { id: string; vendor: string }>(
  engines: T[],
  preference: string[],
  limit: number,
): T[] {
  if (engines.length <= limit) return engines;
  const preferred = preferenceSort(engines, preference);
  const selected: T[] = [];
  for (const engine of preferred) {
    if (selected.length >= limit) break;
    if (!selected.some((item) => item.vendor === engine.vendor)) {
      selected.push(engine);
    }
  }
  for (const engine of preferred) {
    if (selected.length >= limit) break;
    if (!selected.some((item) => item.id === engine.id)) {
      selected.push(engine);
    }
  }
  return selected;
}

export function selectHedgeEngines<T extends { id: string; vendor: string }>(engines: T[]): T[] {
  return chooseVendorDiverse(engines, ['flash', 'qwen', 'pro', 'glm'], 2);
}

export function selectFuseEngines<T extends { id: string; vendor: string }>(
  engines: T[],
  excludeEngineId?: string,
): T[] {
  const pool = excludeEngineId ? engines.filter((engine) => engine.id !== excludeEngineId) : engines;
  return chooseVendorDiverse(pool, ['pro', 'qwen', 'flash', 'glm'], 3);
}
