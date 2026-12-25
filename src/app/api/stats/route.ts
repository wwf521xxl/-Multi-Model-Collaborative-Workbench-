import { getCircuitSnapshot } from '@/lib/circuit';
import { getStats } from '@/lib/db';
import { getEngineStatuses } from '@/lib/engines';
import { jsonResponse } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  return jsonResponse({
    stats: getStats(),
    circuits: getCircuitSnapshot(),
    engines: getEngineStatuses(),
  });
}
