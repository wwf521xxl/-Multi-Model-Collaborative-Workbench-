import { getRun } from '@/lib/db';
import { jsonResponse } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  const run = getRun(id);
  if (!run) {
    return jsonResponse({ error: 'RUN_NOT_FOUND', message: '运行记录不存在' }, { status: 404 });
  }
  return jsonResponse({ run });
}
