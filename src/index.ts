import { McpServer } from "@modelcontextprotocol/sdk/server/mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { QueryAthenaTool } from "./tools/query-athena/tool.js";

/**
 * Main entry point for the Athena MCP server
 * This server provides tools for querying Amazon Athena
 */

// Create a new MCP server
const server = new McpServer({
  name: "athena-mcp",
  version: "1.0.0"
});

// List of all available tools
const tools = [
  QueryAthenaTool
];

// Register all tools
tools.forEach(Tool => {
  server.tool(
    Tool.name,
    Tool.description,
    Tool.paramSchema,
    Tool.cb
  );
});

// Start server with stdio transport
const transport = new StdioServerTransport();
server.connect(transport);