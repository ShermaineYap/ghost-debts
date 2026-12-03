import { handleReadPage } from "@/lib/readRoute";

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleReadPage(request);
}
