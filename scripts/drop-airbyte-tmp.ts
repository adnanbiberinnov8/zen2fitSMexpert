import { MongoClient } from 'mongodb';

async function dropAirbyteTmpCollections() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('MONGODB_URI environment variable is not set');
    process.exit(1);
  }

  const client = new MongoClient(mongoUri);
  try {
    await client.connect();
    const db = client.db('users');

    const collections = await db.listCollections().toArray();
    const tmpCollections = collections
      .map(c => c.name)
      .filter(name => name.startsWith('airbyte_tmp_'));

    if (tmpCollections.length === 0) {
      console.log('No airbyte_tmp_* collections found.');
      return;
    }

    console.log(`Found ${tmpCollections.length} airbyte_tmp_* collections:`);
    for (const name of tmpCollections) {
      const count = await db.collection(name).countDocuments();
      console.log(`  - ${name} (${count} documents)`);
    }

    console.log('\nDropping collections...');
    for (const name of tmpCollections) {
      await db.collection(name).drop();
      console.log(`  ✅ Dropped ${name}`);
    }

    console.log(`\nDone. Dropped ${tmpCollections.length} collections.`);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    await client.close();
  }
}

dropAirbyteTmpCollections();
