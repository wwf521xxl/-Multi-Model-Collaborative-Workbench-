import { z } from 'zod';
import { saveFeedback } from '@/lib/db';
import { jsonResponse } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const feedbackSchema = z.object({
  runId: z.string().min(1),
  rating: z.enum(['up', 'down']),
  comment: z.string().max(500).optional(),
});

export async function POST(request: Request): Promise<Response> {
  try {
    const body = feedbackSchema.parse(await request.json());
    saveFeedback(body.runId, body.rating, body.comment);
    return jsonResponse({ ok: true });
  } catch (error) {
    return jsonResponse(
      {
        error: 'INVALID_FEEDBACK',
        message: error instanceof Error ? error.message : '反馈参数不合法',
      },
      { status: 400 },
    );
  }
}
