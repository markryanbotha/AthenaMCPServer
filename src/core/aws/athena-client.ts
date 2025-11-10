import {
  AthenaClient,
  StartQueryExecutionCommand,
  GetQueryExecutionCommand,
  GetQueryResultsCommand,
  QueryExecutionState,
  ColumnInfo,
  Datum,
  GetQueryExecutionCommandOutput,
  GetQueryResultsCommandOutput,
} from "@aws-sdk/client-athena";
import { fromIni } from "@aws-sdk/credential-providers";

/**
 * AthenaQueryClient provides a simplified interface for executing queries against Amazon Athena
 * and retrieving the results.
 */
export class AthenaQueryClient {
  private client: AthenaClient;
  private workGroup: string;
  private outputLocation: string;
  private database: string;
  private catalog: string;

  /**
   * Creates a new AthenaQueryClient
   *
   * @param region AWS region
   * @param workGroup Athena workgroup to use
   * @param outputLocation S3 location for query results
   * @param database Default database to query
   * @param catalog Default catalog (data source) to query
   * @param profile Optional AWS profile name to use from shared credentials file
   */
  constructor(
    region: string,
    workGroup: string,
    outputLocation: string,
    database: string,
    catalog: string,
    profile?: string
  ) {
    const clientConfig: any = { region };

    // If a profile is specified, use credentials from the shared credentials file
    if (profile) {
      clientConfig.credentials = fromIni({ profile });
    }

    this.client = new AthenaClient(clientConfig);
    this.workGroup = workGroup;
    this.outputLocation = outputLocation;
    this.database = database;
    this.catalog = catalog;
  }

  /**
   * Executes a query and waits for it to complete
   *
   * @param query SQL query to execute
   * @returns Query results as an array of objects
   */
  async executeQuery(query: string): Promise<QueryResult> {
    try {
      // Start the query execution
      const queryExecutionId = await this.startQueryExecution(query);

      // Wait for the query to complete
      const queryExecution = await this.waitForQueryToComplete(
        queryExecutionId
      );

      // Check if the query failed
      if (
        queryExecution.QueryExecution?.Status?.State ===
        QueryExecutionState.FAILED
      ) {
        throw new Error(
          `Query failed: ${queryExecution.QueryExecution.Status.StateChangeReason}`
        );
      }

      // Get the query results
      return await this.getQueryResults(queryExecutionId);
    } catch (error) {
      throw error;
    }
  }

  /**
   * Starts a query execution
   *
   * @param query SQL query to execute
   * @returns Query execution ID
   */
  private async startQueryExecution(query: string): Promise<string> {
    const command = new StartQueryExecutionCommand({
      QueryString: query,
      QueryExecutionContext: {
        Database: this.database,
        Catalog: this.catalog,
      },
      ResultConfiguration: {
        OutputLocation: this.outputLocation,
      },
      WorkGroup: this.workGroup,
    });

    const response = await this.client.send(command);

    if (!response.QueryExecutionId) {
      throw new Error("Failed to start query execution");
    }

    return response.QueryExecutionId;
  }

  /**
   * Waits for a query to complete
   *
   * @param queryExecutionId Query execution ID
   * @returns Query execution details
   */
  private async waitForQueryToComplete(
    queryExecutionId: string
  ): Promise<GetQueryExecutionCommandOutput> {
    const command = new GetQueryExecutionCommand({
      QueryExecutionId: queryExecutionId,
    });

    let queryExecution;
    let status;

    // Poll until the query completes or fails
    do {
      queryExecution = await this.client.send(command);
      status = queryExecution.QueryExecution?.Status?.State;

      if (
        status === QueryExecutionState.FAILED ||
        status === QueryExecutionState.CANCELLED
      ) {
        throw new Error(
          `Query failed: ${queryExecution.QueryExecution?.Status?.StateChangeReason}`
        );
      }

      if (status !== QueryExecutionState.SUCCEEDED) {
        // Wait before polling again
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } while (status !== QueryExecutionState.SUCCEEDED);

    return queryExecution;
  }

  /**
   * Gets the results of a completed query
   *
   * @param queryExecutionId Query execution ID
   * @returns Query results
   */
  private async getQueryResults(
    queryExecutionId: string
  ): Promise<QueryResult> {
    const command = new GetQueryResultsCommand({
      QueryExecutionId: queryExecutionId,
    });

    const response = await this.client.send(command);

    return this.processQueryResults(response);
  }

  /**
   * Processes query results into a more usable format
   *
   * @param response Raw query results
   * @returns Processed query results
   */
  private processQueryResults(
    response: GetQueryResultsCommandOutput
  ): QueryResult {
    if (
      !response.ResultSet ||
      !response.ResultSet.Rows ||
      !response.ResultSet.ResultSetMetadata
    ) {
      return {
        columns: [],
        rows: [],
      };
    }

    const columnInfo = response.ResultSet.ResultSetMetadata.ColumnInfo || [];
    const rows = response.ResultSet.Rows || [];

    // Extract column names
    const columns = columnInfo.map((col: ColumnInfo) => ({
      name: col.Name || "",
      type: col.Type || "",
    }));

    // Skip the header row (first row contains column names)
    const dataRows = rows.slice(1);

    // Convert rows to objects
    const processedRows = dataRows.map((row: any) => {
      const rowData: Record<string, any> = {};

      if (row.Data) {
        row.Data.forEach((datum: Datum, index: number) => {
          if (index < columns.length) {
            const columnName = columns[index].name;
            rowData[columnName] = datum.VarCharValue || null;
          }
        });
      }

      return rowData;
    });

    return {
      columns,
      rows: processedRows,
    };
  }
}

/**
 * Column information
 */
export interface Column {
  name: string;
  type: string;
}

/**
 * Query result
 */
export interface QueryResult {
  columns: Column[];
  rows: Record<string, any>[];
}
