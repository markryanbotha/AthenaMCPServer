import { z } from "zod";
import { RequestHandlerExtra } from "@modelcontextprotocol/sdk/dist/esm/shared/protocol.js";
import {
  AthenaQueryClient,
  QueryResult,
} from "../../core/aws/athena-client.js";

/**
 * Tool for executing SQL queries against Amazon Athena
 */
export const QueryAthenaTool = {
  name: "query_athena",
  description: "Execute SQL queries against Amazon Athena and retrieve results",

  // Define the parameter schema using zod
  paramSchema: {
    query: z.string().describe("SQL query to execute"),
    database: z
      .string()
      .optional()
      .describe("Database to query (optional, uses default if not specified)"),
    region: z
      .string()
      .optional()
      .describe("AWS region (optional, uses default if not specified)"),
    format: z
      .enum(["json", "table", "csv"])
      .optional()
      .describe("Result format (json, table, or csv)"),
    profile: z
      .string()
      .optional()
      .describe(
        "AWS profile name to use from shared credentials file (optional)"
      ),
  },

  // Callback function that executes when the tool is invoked
  cb: async (
    args: {
      query: string;
      database?: string;
      region?: string;
      format?: "json" | "table" | "csv";
      profile?: string;
    },
    extra: RequestHandlerExtra
  ) => {
    try {
      // Get configuration from environment variables or use defaults
      const region = args.region || process.env.AWS_REGION || "us-east-1";
      const workGroup = process.env.ATHENA_WORKGROUP || "primary";
      const outputLocation =
        process.env.ATHENA_OUTPUT_LOCATION || "s3://aws-athena-query-results/";
      const database =
        args.database || process.env.ATHENA_DATABASE || "default";
      const format = args.format || "csv";
      const profile = args.profile || process.env.AWS_PROFILE;

      console.log(
        `Executing Athena query in ${region} on database ${database}`
      );
      if (profile) {
        console.log(`Using AWS profile: ${profile}`);
      }
      console.log(`Query: ${args.query}`);

      // Create Athena client
      const athenaClient = new AthenaQueryClient(
        region,
        workGroup,
        outputLocation,
        database,
        profile
      );

      // Execute the query
      const result = await athenaClient.executeQuery(args.query);

      // Format the results based on the requested format
      const formattedResult = formatQueryResult(result, format);

      return {
        content: [
          {
            type: "text" as const,
            text: formattedResult,
          },
        ],
      };
    } catch (error) {
      console.error("Error executing Athena query:", error);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                error: error instanceof Error ? error.message : "Unknown error",
                details: error instanceof Error ? error.stack : undefined,
              },
              null,
              2
            ),
          },
        ],
        isError: true,
      };
    }
  },
};

/**
 * Formats query results based on the requested format
 *
 * @param result Query result
 * @param format Format type (json, table, or csv)
 * @returns Formatted result as a string
 */
function formatQueryResult(result: QueryResult, format: string): string {
  switch (format) {
    case "json":
      return JSON.stringify(result.rows, null, 2);

    case "csv":
      // Create CSV header
      const header = result.columns.map((col) => col.name).join(",");

      // Create CSV rows
      const rows = result.rows.map((row) => {
        return result.columns
          .map((col) => {
            const value = row[col.name];
            // Quote strings with commas
            return typeof value === "string" && value.includes(",")
              ? `"${value}"`
              : value;
          })
          .join(",");
      });

      return [header, ...rows].join("\n");

    case "table":
    default:
      if (result.rows.length === 0) {
        return "No results found.";
      }

      // Create a formatted table
      const columnWidths = result.columns.map((col) => {
        // Start with the column name length
        let width = col.name.length;

        // Check all values in this column to find the maximum width
        result.rows.forEach((row) => {
          const value = row[col.name];
          const valueStr = value !== null ? String(value) : "NULL";
          width = Math.max(width, valueStr.length);
        });

        return width + 2; // Add padding
      });

      // Create header row
      const headerRow = result.columns
        .map((col, i) => col.name.padEnd(columnWidths[i]))
        .join(" | ");

      // Create separator row
      const separatorRow = result.columns
        .map((_, i) => "-".repeat(columnWidths[i]))
        .join("-+-");

      // Create data rows
      const dataRows = result.rows.map((row) => {
        return result.columns
          .map((col, i) => {
            const value = row[col.name];
            const valueStr = value !== null ? String(value) : "NULL";
            return valueStr.padEnd(columnWidths[i]);
          })
          .join(" | ");
      });

      return [headerRow, separatorRow, ...dataRows].join("\n");
  }
}
