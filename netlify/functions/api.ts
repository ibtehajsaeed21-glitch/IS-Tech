import serverless from 'serverless-http';
import type { Handler, HandlerResponse } from '@netlify/functions';
import { createApiApp } from '../../server/appFactory.ts';
import { isSheetsEnvConfigured, SheetsStore } from '../../server/sheetsStore.ts';

let sheetsStoreInstance: SheetsStore | null = null;

function getNetlifyStore(): SheetsStore {
  if (!isSheetsEnvConfigured()) {
    throw new Error(
      'Google Sheets credentials (GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_SHEET_ID) are required in Netlify environment variables.'
    );
  }
  if (!sheetsStoreInstance) {
    sheetsStoreInstance = new SheetsStore();
  }
  return sheetsStoreInstance;
}

const app = createApiApp(() => getNetlifyStore());
const baseHandler = serverless(app);

export const handler: Handler = async (event, context): Promise<HandlerResponse> => {
  context.callbackWaitsForEmptyEventLoop = false;
  const response = (await baseHandler(event, context)) as HandlerResponse | undefined;
  return response ?? { statusCode: 500, body: JSON.stringify({ error: 'Internal server error' }) };
};
