import { AIMessage } from '@langchain/core/messages'

/**
 * Sanitized reconstruction of trace 53c3… . The historical trace retained
 * only finish_reason plus empty parsed/tool-call shells. The malformed
 * arguments below use LangChain's public invalid_tool_calls shape and are
 * synthetic; they are not recovered historical payloads.
 */
export const malformedDecisionTraceFixture = {
  source: 'synthetic' as const,
  traceReference: '53c3…',
  rawArguments: '{"kind":"actions","actions":[',
  expectedFailure: {
    stage: 'invalid_json' as const,
    message: 'Unexpected end of JSON input',
    issuePaths: [],
  },
  response: {
    parsed: null,
    raw: new AIMessage({
      content: '',
      response_metadata: { finish_reason: 'tool_calls' },
      invalid_tool_calls: [{
        type: 'invalid_tool_call',
        id: 'call-redacted',
        name: 'agent_decision',
        args: '{"kind":"actions","actions":[',
        error: 'Unexpected end of JSON input',
      }],
      additional_kwargs: {
        tool_calls: [{
          id: 'call-redacted',
          type: 'function',
          function: {
            name: 'agent_decision',
            arguments: '{"kind":"actions","actions":[',
          },
        }],
      },
    }),
  },
} as const
