import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { commands } from "./commands.js";
const server = new McpServer({ name: "phase", version: "1.0.0" });
for (const [key, { description, input }] of Object.entries(commands)) {
  server.registerTool(
    key,
    { description, inputSchema: input },
    async (args) => {
      const res = await fetch(
        "http://127.0.0.1:" + (process.env.PHASE_PORT || 4173) + "/api",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key, args }),
        },
      );
      return {
        isError: !res.ok,
        content: [{ type: "text", text: await res.text() }],
      };
    },
  );
}
await server.connect(new StdioServerTransport());
