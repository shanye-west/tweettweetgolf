/** Restore scripts/data/firestore-snapshot.json into an empty local Firestore emulator. */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const SNAPSHOT_PATH = join(__dirname, 'data', 'firestore-snapshot.json');
const projectId = 'demo-tweettweetgolf-history';

// === HELPERS ===

/**
 * Recursively converts serialized Timestamps back to Firestore Timestamps.
 */
function deserializeValue(value) {
  if (value === null || value === undefined) {
    return value;
  }
  
  // Handle serialized Timestamp
  if (typeof value === 'object' && value.__type === 'Timestamp' && value.value) {
    return Timestamp.fromDate(new Date(value.value));
  }
  
  // Handle arrays
  if (Array.isArray(value)) {
    return value.map(deserializeValue);
  }
  
  // Handle plain objects
  if (typeof value === 'object') {
    const deserialized = {};
    for (const [k, v] of Object.entries(value)) {
      deserialized[k] = deserializeValue(v);
    }
    return deserialized;
  }
  
  // Primitives pass through
  return value;
}

// === MAIN ===

async function main() {
  console.log('=== Firestore Seed Script ===\n');

  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
    throw new Error('Snapshot restore requires a local Firestore emulator.');
  }

  // Check for snapshot file
  if (!existsSync(SNAPSHOT_PATH)) {
    console.error(`❌ Snapshot file not found at:\n   ${SNAPSHOT_PATH}`);
    console.error('\nRun the export script first: npm run export');
    process.exit(1);
  }

  initializeApp({ projectId });
  const db = getFirestore();
  console.log(`📦 Connected to project: ${projectId}\n`);
  
  // === SAFETY CHECK: Ensure database is EMPTY ===
  console.log('🔒 Running safety check...');
  
  const existingCollections = await db.listCollections();
  
  for (const collection of existingCollections) {
    const snapshot = await collection.limit(1).get();
    if (!snapshot.empty) {
      console.error(`\n❌ SAFETY CHECK FAILED!`);
      console.error(`   Found existing data in collection: "${collection.id}"`);
      console.error(`\n   This script only runs on an EMPTY database to prevent accidents.`);
      console.error(`\n   Target project: ${projectId}`);
      process.exit(1);
    }
  }
  
  console.log('   ✓ Database is empty, safe to proceed.\n');

  // Load snapshot
  const snapshot = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));
  const collectionNames = Object.keys(snapshot);
  
  if (collectionNames.length === 0) {
    console.log('⚠️  Snapshot file is empty, nothing to seed.');
    process.exit(0);
  }

  console.log(`📂 Seeding ${collectionNames.length} collections: ${collectionNames.join(', ')}\n`);

  // Seed each collection
  let totalDocs = 0;

  for (const collectionName of collectionNames) {
    const collectionData = snapshot[collectionName];
    const docIds = Object.keys(collectionData);
    
    for (const docId of docIds) {
      const docData = deserializeValue(collectionData[docId]);
      await db.collection(collectionName).doc(docId).set(docData);
      totalDocs++;
    }
    
    console.log(`   ✓ ${collectionName}: ${docIds.length} documents`);
  }

  console.log(`\n✅ Seed complete!`);
  console.log(`   Total: ${totalDocs} documents across ${collectionNames.length} collections`);
  console.log(`   Target project: ${projectId}`);
}

main().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
