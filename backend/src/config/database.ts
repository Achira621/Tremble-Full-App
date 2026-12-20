import path from 'path';
import { createClient } from '@insforge/sdk';
import { logger } from '../utils/logger';
import { neonClient } from './neonAdapter';

// Priority: Neon Postgres (DATABASE_URL) -> Local SQLite (USE_LOCAL_DB=true) -> InsForge cloud
export const isNeonDb = Boolean(process.env.DATABASE_URL);
export const isLocalDb = !isNeonDb && process.env.USE_LOCAL_DB === 'true';

// Ensure required environment variables are present (for InsForge cloud mode)
const insforgeUrl = process.env.VITE_INSFORGE_URL || process.env.INSFORGE_URL || 'https://ubeq5da7.us-east.insforge.app';
const insforgeKey = process.env.VITE_INSFORGE_ANON_KEY || process.env.INSFORGE_ANON_KEY || 'anon_8683f0ca89e3827776c1dd5abb3c7e957a9b665d1513eb6eb1528e24af9bc677';

let client: any;
if (isNeonDb) {
    client = neonClient;
} else if (isLocalDb) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { localInsforge } = require(path.resolve(__dirname, '../../../local-server/localDbAdapter.js'));
    client = localInsforge;
} else {
    client = createClient({
        baseUrl: insforgeUrl,
        anonKey: insforgeKey
    });
}

// Create and export the active database/storage client (Neon Postgres, local SQLite, or InsForge cloud)
export const insforge: any = client;

const connectDB = async (): Promise<void> => {
    if (isNeonDb) {
        logger.info('Initialized Neon Postgres Database Connection');
        console.log('[DB] Connected to Neon Postgres (DATABASE_URL)');
        return;
    }
    if (isLocalDb) {
        logger.info(`Initialized LOCAL SQLite Database at ${client.dbPath}`);
        console.log(`[DB] Connected to LOCAL SQLite Database: ${client.dbPath}`);
        return;
    }
    logger.info('Initialized InsForge Client Connection');
    console.log('[DB] Connected to InsForge SDK');
};

export default connectDB;
