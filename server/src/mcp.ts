/**
 * A small MCP endpoint (Streamable HTTP, JSON answers) for read-only tools.
 * It is written by hand because the free Workers plan allows 10 ms of CPU per request, and the
 * official SDK used 12 to 20 ms on a cold start. test/e2e.test.mjs checks it with the official client.
 *
 * Two generations of the protocol are served:
 * - 2026-07-28: stateless, each request carries its version in params._meta and in headers
 * - 2025-11-25 and earlier: the client calls "initialize" first; no session is needed here
 */
import { env } from "cloudflare:workers";
import { type Filters, NOTHING, list, read, search } from "./courses";
import { DAILY, type Result } from "./stats";

const MODERN = "2026-07-28";
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const META = "io.modelcontextprotocol/";
const SERVER = { name: "estin-mcp", title: "ESTIN materials", version: "0.1.0" };
const MAX_BODY = 64 * 1024;

const FEEDBACK = `${(env as { PUBLIC_URL: string }).PUBLIC_URL}/feedback`;

const INSTRUCTIONS = `Course material of ESTIN (Bejaia, Algeria): lectures, exercise sheets (td), labs (tp), past exams and corrections, as Markdown.
- Covered now: 2CS (4th year), semester 1 only. The other years, 2CS semester 2 and the specialities (AI, cybersecurity, IoT) are not here yet: say so instead of guessing what those courses contain.
- If it is not clear which subject, sheet, exam or year the student means, ask them one short question before you call a tool. If it is clear, do not ask.
- Each student has a limited number of calls a day. Read what you need in one call (get_document takes up to 3 ids), and do not read again what is already in this conversation.
- Look here before answering a question about an ESTIN course, and follow the professors' notation, method and exam style.
- Most material is in French: search with French keywords. Answer in the student's language.
- "unsolved" files hold only the problem. get_document names the possible correction: read it first. If there is none, solve it yourself and say that the solution is yours, not the professor's.
- Say which document and page you used. The material can contain mistakes: point them out instead of repeating them. For a mistake or a missing document, give the student this link: ${FEEDBACK}`;

// ---- tools ----

/** With these in the tool description, the AI does not need a first call to learn them. test/e2e.test.mjs compares them with the database. */
const SUBJECTS = {
  "advanced-databases": "BDDA",
  "cloud-computing": "CLD",
  "data-analysis": "ANAD",
  "data-science": "FDS",
  "problem-complexity": "complexité",
  "project-management": "conduite de projet",
  "software-engineering": "GL",
  "technical-english": "anglais",
};

type Property = {
  type: "string" | "integer" | "boolean";
  description?: string;
  enum?: string[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  default?: number;
};
type Args = Record<string, string | number | boolean | undefined>;
type Tool = {
  title: string;
  description: string;
  properties: Record<string, Property>;
  required?: string[];
  /** "what" is the document or subject, for the counts. Only names that exist. */
  run: (db: D1Database, args: Args) => Promise<{ text: string; found?: string[] }>;
  /** Keep the answer in memory for a while. Never for a search: questions are not kept. */
  keep?: boolean;
};

/** Shown to the model as a failed tool call, so it can correct itself. */
class ToolError extends Error {}

const filters: Record<string, Property> = {
  year: { type: "integer", minimum: 1, maximum: 5, description: "Year of study: 1 is 1CP, 2 is 2CP, 3 is 1CS, 4 is 2CS, 5 is 3CS" },
  semester: { type: "integer", minimum: 1, maximum: 2 },
  subject: { type: "string", maxLength: 60, description: `One of: ${Object.entries(SUBJECTS).map(([name, short]) => `${name} (${short})`).join(", ")}` },
  type: { type: "string", enum: ["lecture", "td", "tp", "exam", "correction", "summary", "project", "syllabus"] },
  solved: { type: "boolean", description: "true: with solutions, false: problem only" },
  exam_year: { type: "string", pattern: "^\\d{4}-\\d{4}$", description: 'For exams, for example "2024-2025"' },
};
const pick = (args: Args) => Object.fromEntries(Object.keys(filters).map((name) => [name, args[name]])) as Filters;

const TOOLS: Record<string, Tool> = {
  get_document: {
    title: "Read a course document",
    description:
      "Returns the full text of a lecture, exercise sheet, lab, exam or correction as Markdown with LaTeX. Long documents come in parts: the answer says when another part exists. To save calls, ask for a sheet, its correction and its lecture together.",
    keep: true,
    properties: {
      id: { type: "string", maxLength: 400, description: "Document id from list_documents or search_documents, or up to 3 ids separated by commas" },
      part: { type: "integer", minimum: 1, maximum: 1000, default: 1 },
    },
    required: ["id"],
    run: async (db, args) => {
      const ids = [...new Set(String(args.id).split(",").map((id) => id.trim()).filter(Boolean))];
      if (ids.length > 3) throw new ToolError("At most 3 documents in one call.");
      if (ids.length > 1 && args.part !== 1) throw new ToolError('"part" works with one document at a time.');
      const answer = await read(db, ids, args.part as number);
      if (!answer.found.length) throw new ToolError(`No document has the id "${args.id}". Get ids from list_documents or search_documents.`);
      return answer;
    },
  },
  list_documents: {
    title: "List course documents",
    description:
      "Lists the documents of a subject with their ids. Give the subject, and the type if you know it. With no argument, returns only how many documents each subject has.",
    keep: true,
    properties: { ...filters, offset: { type: "integer", minimum: 0, maximum: 100000, default: 0 } },
    run: async (db, args) => ({ text: await list(db, pick(args), args.offset as number) }),
  },
  search_documents: {
    title: "Search course material",
    description:
      "Keyword search in the full text of all documents. Returns short extracts with the document id and page; read the document with get_document for the full context. Use a few precise keywords, in French for most subjects. Accents do not matter.",
    properties: {
      query: { type: "string", minLength: 1, maxLength: 200 },
      ...filters,
      limit: { type: "integer", minimum: 1, maximum: 10, default: 5 },
    },
    required: ["query"],
    run: async (db, args) => ({ text: await search(db, args.query as string, pick(args), args.limit as number) }),
  },
};

const TOOL_LIST = Object.entries(TOOLS).map(([name, { title, description, properties, required }]) => ({
  name,
  title,
  description,
  inputSchema: { type: "object", properties, ...(required && { required }), additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));

/** Checks arguments against a tool's schema. Models often send null, "" or "4": those are accepted. */
export function check(tool: Pick<Tool, "properties" | "required">, input: unknown): Args {
  if (input !== undefined && (typeof input !== "object" || input === null || Array.isArray(input))) {
    throw new ToolError("The arguments must be an object.");
  }
  const given = (input ?? {}) as Record<string, unknown>;
  const unknown = Object.keys(given).filter((name) => !Object.hasOwn(tool.properties, name));
  if (unknown.length) {
    throw new ToolError(`Unknown argument: ${unknown.join(", ").slice(0, 100)}. Allowed: ${Object.keys(tool.properties).join(", ")}.`);
  }
  const args: Args = {};
  for (const [name, rule] of Object.entries(tool.properties)) {
    let value = given[name];
    if (value === undefined || value === null || value === "") {
      if (tool.required?.includes(name)) throw new ToolError(`"${name}" is required.`);
      args[name] = rule.default;
      continue;
    }
    if (rule.type === "integer" && typeof value === "string" && /^\d{1,9}$/.test(value)) value = Number(value);
    if (rule.type === "boolean" && (value === "true" || value === "false")) value = value === "true";
    const right = rule.type === "integer" ? Number.isInteger(value) : typeof value === rule.type;
    if (!right) throw new ToolError(`"${name}" must be of type ${rule.type}.`);
    if (typeof value === "string") {
      if (rule.enum && !rule.enum.includes(value)) throw new ToolError(`"${name}" must be one of: ${rule.enum.join(", ")}.`);
      if (value.length > (rule.maxLength ?? 200)) throw new ToolError(`"${name}" is too long (at most ${rule.maxLength ?? 200} characters).`);
      if (rule.pattern && !new RegExp(rule.pattern).test(value)) throw new ToolError(`"${name}" must look like: ${rule.description}.`);
    }
    if (typeof value === "number" && (value < rule.minimum! || value > rule.maximum!)) {
      throw new ToolError(`"${name}" must be between ${rule.minimum} and ${rule.maximum}.`);
    }
    args[name] = value as string | number | boolean;
  }
  return args;
}

const LIMIT = `This student already used the ${DAILY} calls of today. Do not call these tools again today: they work again at midnight, Algeria time. Tell the student, and go on with what is already in this conversation.`;

/** What a tool call was about, for the counts in stats.ts. */
export type Called = { kind: string; what: string[]; result: Result; ms: number };

// Before an exam, many students read the same documents. Answers kept here cost no database reads.
// A document changed with scripts/sync.py can show its old text for this long.
const KEEP = 10 * 60_000;
const kept = new Map<string, { at: number; answer: Awaited<ReturnType<Tool["run"]>> }>();

async function run(db: D1Database, tool: Tool, name: string, args: Args) {
  if (!tool.keep) return tool.run(db, args);
  const key = JSON.stringify([name, args]);
  const old = kept.get(key);
  if (old && Date.now() - old.at < KEEP) return old.answer;
  const answer = await tool.run(db, args);
  kept.delete(key);
  kept.set(key, { at: Date.now(), answer });
  if (kept.size > 150) kept.delete(kept.keys().next().value!); // the oldest: at most about 12 MB in total
  return answer;
}

async function callTool(db: D1Database, name: string, input: unknown, report: (called: Called) => void, over: Promise<boolean>) {
  const tool = TOOLS[name];
  const start = Date.now();
  const done = (result: Result, what: string[] = []) => report({ kind: name, what, result, ms: Date.now() - start });
  try {
    const args = check(tool, input);
    const [{ text, found }, stop] = await Promise.all([run(db, tool, name, args), over]);
    if (stop) {
      done("limit");
      return { content: [{ type: "text", text: LIMIT }], isError: true };
    }
    // The document or subject is named only when it was found, so nothing typed by a client is kept.
    if (Object.values(NOTHING).includes(text)) done("empty"); else done("ok", found ?? (args.subject ? [String(args.subject)] : []));
    return { content: [{ type: "text", text }] };
  } catch (error) {
    done(error instanceof ToolError ? "mistake" : "failed");
    if (!(error instanceof ToolError)) console.error("tool failed:", error);
    const text = error instanceof ToolError ? error.message : "The server had a problem. Try again in a moment.";
    return { content: [{ type: "text", text }], isError: true };
  }
}

// ---- protocol ----

type Id = string | number | null;

const failure = (id: Id, status: number, code: number, message: string, data?: unknown) =>
  Response.json({ jsonrpc: "2.0", id, error: { code, message, ...(data !== undefined && { data }) } }, { status });

/** Header values that are not plain ASCII arrive as =?base64?...?= */
function decodeHeader(value: string | null) {
  const encoded = value?.match(/^=\?base64\?(.*)\?=$/)?.[1];
  if (encoded === undefined) return value;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** "over" tells if the student already used all the calls of the day. */
export async function handle(request: Request, db: D1Database, report: (called: Called) => void, over: Promise<boolean>): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) return failure(null, 413, -32600, "Request too large");
  const body = await request.text();
  if (body.length > MAX_BODY) return failure(null, 413, -32600, "Request too large");

  let message: { jsonrpc?: unknown; id?: Id; method?: unknown; params?: Record<string, any> };
  try {
    message = JSON.parse(body);
  } catch {
    return failure(null, 400, -32700, "Parse error");
  }
  if (typeof message !== "object" || message === null || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return failure(null, 400, -32600, "Invalid request");
  }
  const { method, id } = message;
  if (id === undefined) return new Response(null, { status: 202 }); // a notification needs no answer
  if (typeof id !== "string" && typeof id !== "number") return failure(null, 400, -32600, "Invalid request");
  const params = typeof message.params === "object" && message.params !== null ? message.params : {};

  const headerVersion = request.headers.get("MCP-Protocol-Version");
  const metaVersion: unknown = params._meta?.[`${META}protocolVersion`];
  const supported = [MODERN, ...LEGACY];

  if (method === "initialize") {
    const wanted = params.protocolVersion;
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: LEGACY.includes(wanted) ? wanted : LEGACY[0],
        capabilities: { tools: {} },
        serverInfo: SERVER,
        instructions: INSTRUCTIONS,
      },
    });
  }

  const modern = metaVersion !== undefined || (headerVersion !== null && !LEGACY.includes(headerVersion));
  if (modern) {
    const requested = metaVersion ?? headerVersion;
    if (requested !== MODERN) {
      return failure(id, 400, -32022, "Unsupported protocol version", { supported, requested });
    }
    if (metaVersion === undefined || typeof params._meta?.[`${META}clientCapabilities`] !== "object") {
      return failure(id, 400, -32602, "Missing protocol metadata in _meta");
    }
    const sameName = method !== "tools/call" || decodeHeader(request.headers.get("Mcp-Name")) === params.name;
    if (headerVersion !== metaVersion || request.headers.get("Mcp-Method") !== method || !sameName) {
      return failure(id, 400, -32020, "The HTTP headers do not match the request body");
    }
  }

  /** The newest protocol asks for these extra fields. "cache" is for answers that rarely change. */
  const success = (result: Record<string, unknown>, cache = false) =>
    Response.json({
      jsonrpc: "2.0",
      id,
      result: modern
        ? {
            resultType: "complete",
            ...result,
            ...(cache && { ttlMs: 3_600_000, cacheScope: "public" }),
            _meta: { [`${META}serverInfo`]: SERVER },
          }
        : result,
    });

  if (method === "tools/call") {
    if (typeof params.name !== "string" || !Object.hasOwn(TOOLS, params.name)) return failure(id, modern ? 400 : 200, -32602, "Unknown tool");
    return success(await callTool(db, params.name, params.arguments, report, over));
  }
  if (method === "tools/list") return success({ tools: TOOL_LIST }, true);
  if (method === "server/discover") {
    return success({ supportedVersions: supported, capabilities: { tools: {} }, instructions: INSTRUCTIONS }, true);
  }
  if (method === "ping" && !modern) return success({});
  return failure(id, modern ? 404 : 200, -32601, "Method not found");
}
