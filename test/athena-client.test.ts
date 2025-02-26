import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  AthenaClient,
  StartQueryExecutionCommand,
  GetQueryExecutionCommand,
  GetQueryResultsCommand,
  QueryExecutionState
} from '@aws-sdk/client-athena';
import { AthenaQueryClient } from '../src/core/aws/athena-client';

// Mock the AWS SDK
vi.mock('@aws-sdk/client-athena', async () => {
  const actual = await vi.importActual('@aws-sdk/client-athena');
  return {
    ...actual,
    AthenaClient: vi.fn(() => ({
      send: vi.fn()
    }))
  };
});

describe('AthenaQueryClient', () => {
  let athenaClient: AthenaQueryClient;
  let mockAwsClient: any;

  beforeEach(() => {
    // Reset mocks
    vi.clearAllMocks();
    
    // Create a new client for each test
    athenaClient = new AthenaQueryClient(
      'us-east-1',
      'test-workgroup',
      's3://test-bucket/results/',
      'test-database'
    );
    
    // Get the mocked AWS client
    mockAwsClient = (AthenaClient as any).mock.results[0].value;
  });

  it('should start a query execution', async () => {
    // Setup mock response
    mockAwsClient.send.mockImplementationOnce(() => ({
      QueryExecutionId: 'test-execution-id'
    }));

    // Call the method via a private method accessor
    const result = await (athenaClient as any).startQueryExecution('SELECT * FROM test_table');
    
    // Verify the result
    expect(result).toBe('test-execution-id');
    
    // Verify the AWS client was called with the correct parameters
    expect(mockAwsClient.send).toHaveBeenCalledTimes(1);
    expect(mockAwsClient.send.mock.calls[0][0]).toBeInstanceOf(StartQueryExecutionCommand);
    expect(mockAwsClient.send.mock.calls[0][0].input).toEqual({
      QueryString: 'SELECT * FROM test_table',
      QueryExecutionContext: {
        Database: 'test-database'
      },
      ResultConfiguration: {
        OutputLocation: 's3://test-bucket/results/'
      },
      WorkGroup: 'test-workgroup'
    });
  });

  it('should wait for a query to complete', async () => {
    // Setup mock responses for polling
    mockAwsClient.send
      // First call returns RUNNING state
      .mockImplementationOnce(() => ({
        QueryExecution: {
          Status: {
            State: QueryExecutionState.RUNNING
          }
        }
      }))
      // Second call returns SUCCEEDED state
      .mockImplementationOnce(() => ({
        QueryExecution: {
          Status: {
            State: QueryExecutionState.SUCCEEDED
          }
        }
      }));

    // Mock setTimeout to avoid actual waiting
    vi.spyOn(global, 'setTimeout').mockImplementation((callback: any) => {
      callback();
      return {} as any;
    });

    // Call the method via a private method accessor
    const result = await (athenaClient as any).waitForQueryToComplete('test-execution-id');
    
    // Verify the AWS client was called with the correct parameters
    expect(mockAwsClient.send).toHaveBeenCalledTimes(2);
    expect(mockAwsClient.send.mock.calls[0][0]).toBeInstanceOf(GetQueryExecutionCommand);
    expect(mockAwsClient.send.mock.calls[0][0].input).toEqual({
      QueryExecutionId: 'test-execution-id'
    });
    
    // Verify the result
    expect(result).toEqual({
      QueryExecution: {
        Status: {
          State: QueryExecutionState.SUCCEEDED
        }
      }
    });
  });

  it('should process query results', async () => {
    // Setup mock response for getQueryResults
    mockAwsClient.send.mockImplementationOnce(() => ({
      ResultSet: {
        ResultSetMetadata: {
          ColumnInfo: [
            { Name: 'id', Type: 'integer' },
            { Name: 'name', Type: 'varchar' }
          ]
        },
        Rows: [
          // Header row
          {
            Data: [
              { VarCharValue: 'id' },
              { VarCharValue: 'name' }
            ]
          },
          // Data rows
          {
            Data: [
              { VarCharValue: '1' },
              { VarCharValue: 'Test 1' }
            ]
          },
          {
            Data: [
              { VarCharValue: '2' },
              { VarCharValue: 'Test 2' }
            ]
          }
        ]
      }
    }));

    // Call the method via a private method accessor
    const result = await (athenaClient as any).getQueryResults('test-execution-id');
    
    // Verify the AWS client was called with the correct parameters
    expect(mockAwsClient.send).toHaveBeenCalledTimes(1);
    expect(mockAwsClient.send.mock.calls[0][0]).toBeInstanceOf(GetQueryResultsCommand);
    expect(mockAwsClient.send.mock.calls[0][0].input).toEqual({
      QueryExecutionId: 'test-execution-id'
    });
    
    // Verify the result
    expect(result).toEqual({
      columns: [
        { name: 'id', type: 'integer' },
        { name: 'name', type: 'varchar' }
      ],
      rows: [
        { id: '1', name: 'Test 1' },
        { id: '2', name: 'Test 2' }
      ]
    });
  });

  it('should execute a query end-to-end', async () => {
    // Setup mock responses for the entire flow
    mockAwsClient.send
      // startQueryExecution
      .mockImplementationOnce(() => ({
        QueryExecutionId: 'test-execution-id'
      }))
      // waitForQueryToComplete (first call)
      .mockImplementationOnce(() => ({
        QueryExecution: {
          Status: {
            State: QueryExecutionState.SUCCEEDED
          }
        }
      }))
      // getQueryResults
      .mockImplementationOnce(() => ({
        ResultSet: {
          ResultSetMetadata: {
            ColumnInfo: [
              { Name: 'id', Type: 'integer' },
              { Name: 'name', Type: 'varchar' }
            ]
          },
          Rows: [
            // Header row
            {
              Data: [
                { VarCharValue: 'id' },
                { VarCharValue: 'name' }
              ]
            },
            // Data rows
            {
              Data: [
                { VarCharValue: '1' },
                { VarCharValue: 'Test 1' }
              ]
            }
          ]
        }
      }));

    // Execute the query
    const result = await athenaClient.executeQuery('SELECT * FROM test_table');
    
    // Verify the result
    expect(result).toEqual({
      columns: [
        { name: 'id', type: 'integer' },
        { name: 'name', type: 'varchar' }
      ],
      rows: [
        { id: '1', name: 'Test 1' }
      ]
    });
    
    // Verify the AWS client was called the expected number of times
    expect(mockAwsClient.send).toHaveBeenCalledTimes(3);
  });
});