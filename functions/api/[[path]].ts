import chatWorker, { type Env } from '../../workers/chat-worker';

interface PagesFunctionContext {
  request: Request;
  env: Env;
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  return chatWorker.fetch(context.request, context.env);
}
