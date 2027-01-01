// https://estin-mcp.pages.dev: hands each request to the estin-mcp Worker, which does all the work.
export default { fetch: (request, env) => env.SERVER.fetch(request) };
