import type { NextRequest } from 'next/server';
import { getCircuitSnapshot } from '@/lib/circuit';
import { getBudgetStatus } from '@/lib/budget';
import { getEngineStatuses, getJudgeRuntimeStatus } from '@/lib/engines';
import { jsonResponse } from '@/lib/http';
import {
  ACCESS_COOKIE,
  accessEnabled,
  accessGateState,
  accessTokenFor,
} from '@/lib/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  const gate = accessGateState();
  const time = new Date().toISOString();
  const minimal = {
    status: gate === 'misconfigured' ? 'misconfigured' : 'ok',
    time,
    accessGate: gate,
  };
  if (gate === 'misconfigured') {
    return jsonResponse(minimal, { status: 503 });
  }

  let authorized = !accessEnabled();
  if (!authorized) {
    const cookie = request.cookies.get(ACCESS_COOKIE)?.value;
    authorized = Boolean(cookie && cookie === (await accessTokenFor()));
  }
  if (!authorized) {
    return jsonResponse(minimal);
  }

  const engines = getEngineStatuses();
  const judge = getJudgeRuntimeStatus();
  return jsonResponse({
    ...minimal,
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
