import { MongoClient, IndexSpecification } from "mongodb";

const LOYALTY_COLLECTION = 'all_users_v2';
const NEWSLETTER_COLLECTION = 'all_users_newsletter';

export interface IndexCreationResult {
  collection: string;
  indexName: string;
  status: 'created' | 'exists' | 'failed';
  error?: string;
}

interface IndexDefinition {
  collection: string;
  index: IndexSpecification;
  name: string;
}

export class MongoDBIndexService {
  private client: MongoClient | null = null;

  private async getClient(): Promise<MongoClient> {
    if (!this.client) {
      this.client = new MongoClient(process.env.MONGODB_URI!);
      await this.client.connect();
    }
    return this.client;
  }

  async createUserCollectionIndexes(): Promise<IndexCreationResult[]> {
    const results: IndexCreationResult[] = [];
    
    try {
      const client = await this.getClient();
      const usersDB = client.db('users');
      
      const indexDefinitions: IndexDefinition[] = [
        { collection: LOYALTY_COLLECTION, index: { userType: 1 } as IndexSpecification, name: 'userType_1' },
        { collection: LOYALTY_COLLECTION, index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { collection: LOYALTY_COLLECTION, index: { 'address.country': 1 } as IndexSpecification, name: 'address_country_1' },
        { collection: LOYALTY_COLLECTION, index: { 'activity.totalSpentEur': -1 } as IndexSpecification, name: 'activity_totalSpentEur_-1' },
        { collection: LOYALTY_COLLECTION, index: { 'consents.consent_email': 1 } as IndexSpecification, name: 'consents_consent_email_1' },
        { collection: LOYALTY_COLLECTION, index: { 'consents.consent_sms': 1 } as IndexSpecification, name: 'consents_consent_sms_1' },
        { collection: LOYALTY_COLLECTION, index: { userType: 1, 'address.country': 1 } as IndexSpecification, name: 'userType_1_country_1' },
        { collection: LOYALTY_COLLECTION, index: { userType: 1, 'activity.totalSpentEur': -1 } as IndexSpecification, name: 'userType_1_totalSpentEur_-1' },
        { collection: LOYALTY_COLLECTION, index: { userType: 1, 'consents.consent_email': 1 } as IndexSpecification, name: 'userType_1_consent_email_1' },
        { collection: NEWSLETTER_COLLECTION, index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { collection: NEWSLETTER_COLLECTION, index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { collection: NEWSLETTER_COLLECTION, index: { 'address.country': 1 } as IndexSpecification, name: 'address_country_1' },
      ];

      console.log(`🔧 Creating ${indexDefinitions.length} indexes for user collections...`);

      for (const def of indexDefinitions) {
        try {
          const collection = usersDB.collection(def.collection);
          
          const existingIndexes = await collection.indexes();
          const indexExists = existingIndexes.some(idx => idx.name === def.name);
          
          if (indexExists) {
            console.log(`✅ Index ${def.name} already exists on ${def.collection}`);
            results.push({
              collection: def.collection,
              indexName: def.name,
              status: 'exists'
            });
          } else {
            await collection.createIndex(def.index, { 
              name: def.name,
              background: true 
            });
            console.log(`✅ Created index ${def.name} on ${def.collection}`);
            results.push({
              collection: def.collection,
              indexName: def.name,
              status: 'created'
            });
          }
        } catch (error: any) {
          console.error(`❌ Failed to create index ${def.name} on ${def.collection}:`, error.message);
          results.push({
            collection: def.collection,
            indexName: def.name,
            status: 'failed',
            error: error.message
          });
        }
      }

      return results;
    } catch (error: any) {
      console.error('❌ Error creating indexes:', error);
      throw error;
    }
  }

  async getIndexStats(): Promise<{collection: string; indexes: any[]}[]> {
    try {
      const client = await this.getClient();
      const usersDB = client.db('users');
      
      const collections = [LOYALTY_COLLECTION, NEWSLETTER_COLLECTION];
      const stats = [];
      
      for (const collName of collections) {
        try {
          const collection = usersDB.collection(collName);
          const indexes = await collection.indexes();
          stats.push({
            collection: collName,
            indexes: indexes.map(idx => ({
              name: idx.name,
              key: idx.key,
              unique: idx.unique || false,
              sparse: idx.sparse || false
            }))
          });
        } catch (error) {
          stats.push({
            collection: collName,
            indexes: []
          });
        }
      }
      
      return stats;
    } catch (error: any) {
      console.error('Error getting index stats:', error);
      throw error;
    }
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
    }
  }
}

export const mongoDBIndexService = new MongoDBIndexService();
