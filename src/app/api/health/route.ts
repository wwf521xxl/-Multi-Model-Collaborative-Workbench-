import { getCircuitSnapshot } from '@/lib/circuit';
import { getBudgetStatus } from '@/lib/budget';
import { getEngineStatuses, getJudgeRuntimeStatus } from '@/lib/engines';
import { jsonResponse } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const engines = getEngineStatuses();
  const judge = getJudgeRuntimeStatus();
  return jsonResponse({
    status: 'ok',
    time: new Date().toISOString(),
    engines: engines.map((engine) => ({
      id: engine.id,
      name: engine.name,
      vendor: engine.vendor,
      model: engine.model,
      configured: engine.configured,
      role: engine.role,
    })),
    judge,
    circuits: getCircuitSnapshot(),
    budget: getBudgetStatus(),
  });
}
