import { defineFunction } from '@aws-amplify/backend';

export const analyzer = defineFunction({
  name: 'letterwise-analyzer',
  entry: './handler.ts',
  runtime: 20,
  memoryMB: 512,
  timeoutSeconds: 29, // AppSync resolvers time out at 30s
  environment: {
    // Set BEDROCK_MODEL_ID to a model you have enabled in your region.
    MODEL_ID: process.env.BEDROCK_MODEL_ID ?? 'us.anthropic.claude-3-5-haiku-20241022-v1:0',
  },
});
