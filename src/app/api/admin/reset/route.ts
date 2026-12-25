import { getCircuitSnapshot, resetCircuit } from '@/lib/circuit';
import { jsonResponse } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  let engineId: string | undefined;
  try {
    const body = (await request.json()) as { engineId?: string };
    engineId = body.engineId;
  } catch {
    // empty body resets all circuits
  }
  resetCircuit(engineId);
  return jsonResponse({ ok: true, circuits: getCircuitSnapshot() });
}
