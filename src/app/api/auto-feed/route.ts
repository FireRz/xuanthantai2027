import { revalidatePath } from "next/cache";
import { authorizedFeed, limited } from "@/server/auth/auto-feed";
import { autoFeed, FeedLimited, manifestSchema, RunConflict } from "@/server/services/auto-feed";
export const maxDuration = 90;
export async function POST(request: Request) {
  if (new URL(request.url).protocol !== "https:" || !authorizedFeed(request.headers))
    return new Response(null, { status: 401 });
  if (limited()) return new Response(null, { status: 429 });
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0 && length <= 4000000)) return new Response(null, { status: 413 });
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || Array.from(form.keys()).length !== 2)
      return new Response(null, { status: 400 });
    const m = manifestSchema.parse(JSON.parse(String(form.get("manifest"))));
    const run = await autoFeed(Buffer.from(await file.arrayBuffer()), m);
    if (run.status === "applied") revalidatePath("/admin/quantities");
    return Response.json(
      { runId: run.runId, status: run.status, pairs: run.pairs, delta: run.delta, note: run.note },
      { status: run.status === "blocked" ? 422 : 200 },
    );
  } catch (error) {
    return new Response(null, {
      status: error instanceof FeedLimited ? 429 : error instanceof RunConflict ? 409 : 400,
    });
  }
}
