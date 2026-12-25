import { countRuns, listRuns } from '@/lib/db';
import { jsonResponse } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get('limit') || 100);
  const offset = Number(url.searchParams.get('offset') || 0);
  const caseId = url.searchParams.get('caseId') || undefined;
  const mode = url.searchParams.get('mode') || undefined;
  const status = url.searchParams.get('status') || undefined;
  const scenario = url.searchParams.get('scenario') || undefined;
  const search = url.searchParams.get('search') || undefined;
  const total = countRuns({ caseId, mode, status, scenario, search });
  const runs = listRuns({
    limit: Number.isFinite(limit) ? limit : 100,
    offset: Number.isFinite(offset) ? offset : 0,
    caseId,
    mode,
    status,
    scenario,
    search,
  });
  return jsonResponse({ runs, total });
}
