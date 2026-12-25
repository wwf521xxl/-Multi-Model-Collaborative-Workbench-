import { loadExperiments } from '@/lib/experiments';
import { jsonResponse } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const dataset = loadExperiments();
  if (!dataset) {
    return jsonResponse(
      { error: 'EXPERIMENTS_NOT_FOUND', message: '尚未生成对比实验数据，请运行 pnpm eval。' },
      { status: 404 },
    );
  }
  return jsonResponse(dataset);
}
