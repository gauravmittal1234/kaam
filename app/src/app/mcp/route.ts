import { handleMcp } from '@/modules/assistant';

/** The MCP server a candidate's own AI assistant connects to. Bearer tokens only. */
export const dynamic = 'force-dynamic';

export const POST = handleMcp;
export const GET = handleMcp;
export const DELETE = handleMcp;
