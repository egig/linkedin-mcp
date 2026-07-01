import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerLoginTool } from "./tools/login.js";
import { registerCreateImagePostTool } from "./tools/createImagePost.js";

const server = new McpServer({
  name: "linkedin-mcp",
  version: "0.1.0",
});

registerLoginTool(server);
registerCreateImagePostTool(server);

const transport = new StdioServerTransport();
await server.connect(transport);
