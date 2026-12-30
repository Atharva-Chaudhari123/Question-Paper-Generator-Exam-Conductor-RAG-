import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import { listExamMonitoringState } from "@/lib/exam-repositories";
import { isLiveKitConfigured } from "@/lib/livekit";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id } = await ctx.params;

    const initial = await listExamMonitoringState(teacher.id, id);
    if (!initial) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    const encoder = new TextEncoder();
    const livekitConfigured = isLiveKitConfigured();
    const startedAt = Date.now();
    const MAX_STREAM_MS = 45_000; // Reconnect cleanly under serverless request limits

    const stream = new ReadableStream({
      async start(controller) {
        const pushSnapshot = (data: unknown) => {
          controller.enqueue(
            encoder.encode(`event: snapshot\ndata: ${JSON.stringify(data)}\n\n`)
          );
        };

        try {
          pushSnapshot({ ...initial, livekitConfigured });

          while (!req.signal.aborted && Date.now() - startedAt < MAX_STREAM_MS) {
            await new Promise((resolve) => setTimeout(resolve, 2500));
            if (req.signal.aborted) break;

            const nextState = await listExamMonitoringState(teacher.id, id);
            if (!nextState) break;
            pushSnapshot({ ...nextState, livekitConfigured });
          }
        } catch (err) {
          controller.enqueue(
            encoder.encode(
              `event: error\ndata: ${JSON.stringify({
                error: err instanceof Error ? err.message : "Stream error",
              })}\n\n`
            )
          );
        } finally {
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to establish live monitoring stream.",
      "[GET /api/exams/[id]/stream]"
    );
  }
}
