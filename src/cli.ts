#!/usr/bin/env node

/**
 * CLI entry point for the Athena MCP server
 * This allows running the server from the command line
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio";
import { QueryAthenaTool } from "./tools/query-athena/tool.js";

// Display startup banner
console.log("Starting Athena MCP Server...");
console.log("This server provides tools for querying Amazon Athena");
console.log("Press Ctrl+C to exit");
console.log("");

// Check for required environment variables
const requiredEnvVars = [
  "AWS_REGION",
  "ATHENA_WORKGROUP",
  "ATHENA_OUTPUT_LOCATION",
  "ATHENA_DATABASE"
];

const missingEnvVars = requiredEnvVars.filter(
  envVar => !process.env[envVar]
);

if (missingEnvVars.length > 0) {
  console.warn("Warning: The following environment variables are not set:");
  missingEnvVars.forEach(envVar => {
    console.warn(`  - ${envVar}`);
  });
  console.warn("Default values will be used for missing variables.");
  console.warn("");
}

// Create a new MCP server
const server = new McpServer({
  name: "athena-mcp",
  version: "1.0.0"
});

// Register the query tool
server.tool(
  QueryAthenaTool.name,
  QueryAthenaTool.description,
  QueryAthenaTool.paramSchema,
  QueryAthenaTool.cb
);

// Start server with stdio transport
const transport = new StdioServerTransport();
server.connect(transport);

console.log("Athena MCP Server is running...");