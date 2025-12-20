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
        // Core field indexes for all_users_v2
        { collection: LOYALTY_COLLECTION, index: { email: 1 } as IndexSpecification, name: 'email_1' },
        { collection: LOYALTY_COLLECTION, index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { collection: LOYALTY_COLLECTION, index: { userType: 1 } as IndexSpecification, name: 'userType_1' },
        { collection: LOYALTY_COLLECTION, index: { 'address.country': 1 } as IndexSpecification, name: 'address_country_1' },
        { collection: LOYALTY_COLLECTION, index: { 'address.city': 1 } as IndexSpecification, name: 'address_city_1' },
        { collection: LOYALTY_COLLECTION, index: { 'address.state': 1 } as IndexSpecification, name: 'address_state_1' },
        { collection: LOYALTY_COLLECTION, index: { 'activity.totalSpentEur': -1 } as IndexSpecification, name: 'activity_totalSpentEur_-1' },
        { collection: LOYALTY_COLLECTION, index: { 'activity.totalSpent': -1 } as IndexSpecification, name: 'activity_totalSpent_-1' },
        { collection: LOYALTY_COLLECTION, index: { 'activity.lastPurchaseDate': -1 } as IndexSpecification, name: 'activity_lastPurchaseDate_-1' },
        { collection: LOYALTY_COLLECTION, index: { 'consents.consent_email': 1 } as IndexSpecification, name: 'consents_consent_email_1' },
        { collection: LOYALTY_COLLECTION, index: { 'consents.consent_sms': 1 } as IndexSpecification, name: 'consents_consent_sms_1' },
        { collection: LOYALTY_COLLECTION, index: { 'preferences.newsletter': 1 } as IndexSpecification, name: 'preferences_newsletter_1' },
        { collection: LOYALTY_COLLECTION, index: { 'preferences.marketing': 1 } as IndexSpecification, name: 'preferences_marketing_1' },
        { collection: LOYALTY_COLLECTION, index: { 'profile.firstName': 1 } as IndexSpecification, name: 'profile_firstName_1' },
        { collection: LOYALTY_COLLECTION, index: { 'profile.lastName': 1 } as IndexSpecification, name: 'profile_lastName_1' },
        { collection: LOYALTY_COLLECTION, index: { 'contact.phone': 1 } as IndexSpecification, name: 'contact_phone_1' },
        { collection: LOYALTY_COLLECTION, index: { 'rawSFData.sfUser.creation_date': -1 } as IndexSpecification, name: 'sfUser_creation_date_-1' },
        
        // Compound indexes for common segment query patterns
        { collection: LOYALTY_COLLECTION, index: { userType: 1, 'address.country': 1 } as IndexSpecification, name: 'userType_1_country_1' },
        { collection: LOYALTY_COLLECTION, index: { userType: 1, 'activity.totalSpentEur': -1 } as IndexSpecification, name: 'userType_1_totalSpentEur_-1' },
        { collection: LOYALTY_COLLECTION, index: { userType: 1, 'consents.consent_email': 1 } as IndexSpecification, name: 'userType_1_consent_email_1' },
        { collection: LOYALTY_COLLECTION, index: { userType: 1, 'address.country': 1, 'consents.consent_email': 1 } as IndexSpecification, name: 'userType_country_consent_email' },
        { collection: LOYALTY_COLLECTION, index: { 'address.country': 1, 'consents.consent_email': 1 } as IndexSpecification, name: 'country_consent_email' },
        { collection: LOYALTY_COLLECTION, index: { 'address.country': 1, 'activity.totalSpentEur': -1 } as IndexSpecification, name: 'country_totalSpentEur' },
        
        // Newsletter collection indexes
        { collection: NEWSLETTER_COLLECTION, index: { email: 1 } as IndexSpecification, name: 'email_1' },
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
