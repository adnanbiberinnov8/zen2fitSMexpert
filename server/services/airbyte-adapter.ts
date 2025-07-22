import { mongoose } from './mongodb';
import type { User, DashboardStats } from '@shared/schema';

// Map Airbyte SF Users data to User schema
function mapAirbyteContactToUser(airbyteDoc: any): User {
  const data = airbyteDoc._airbyte_data;
  
  return {
    _id: airbyteDoc._id,
    username: data.user_name?.split('@')[0] || data.email?.split('@')[0] || `user_${data.id}`,
    email: data.email || data.user_name || '',
    firstName: data.first_name || '',
    lastName: data.last_name || '',
    phone: '',
    dateOfBirth: null,
    address: {
      street: '',
      city: '',
      state: '',
      zipCode: '',
      country: ''
    },
    preferences: {
      categories: [],
      newsletter: data.is_approved || false,
      marketing: false
    },
    createdAt: new Date(data.creation_date || airbyteDoc._airbyte_emitted_at || Date.now()),
    updatedAt: new Date(data.last_modified || airbyteDoc._airbyte_emitted_at || Date.now())
  };
}

export class AirbyteContactService {
  private contactsCollection: any;
  
  constructor() {
    // Use the contacts collection with the most data
    this.contactsCollection = null;
  }
  
  private async getContactsCollection() {
    if (!this.contactsCollection) {
      // Use the specific airbyte_raw_sf_users collection as requested
      this.contactsCollection = mongoose.connection.db.collection('airbyte_raw_sf_users');
    }
    return this.contactsCollection;
  }
  
  async getUser(id: string): Promise<User | undefined> {
    try {
      const collection = await this.getContactsCollection();
      const doc = await collection.findOne({ _id: id });
      return doc ? mapAirbyteContactToUser(doc) : undefined;
    } catch (error) {
      console.error('Error getting user:', error);
      return undefined;
    }
  }
  
  async getUserByEmail(email: string): Promise<User | undefined> {
    try {
      const collection = await this.getContactsCollection();
      const doc = await collection.findOne({ 
        $or: [
          { '_airbyte_data.email': email },
          { '_airbyte_data.user_name': email }
        ]
      });
      return doc ? mapAirbyteContactToUser(doc) : undefined;
    } catch (error) {
      console.error('Error getting user by email:', error);
      return undefined;
    }
  }
  
  async getAllUsers(limit = 100, skip = 0): Promise<User[]> {
    try {
      const collection = await this.getContactsCollection();
      const docs = await collection.find({})
        .skip(skip)
        .limit(limit)
        .toArray();
      
      return docs.map(mapAirbyteContactToUser);
    } catch (error) {
      console.error('Error getting all users:', error);
      return [];
    }
  }
  
  async getUserCount(): Promise<number> {
    try {
      const collection = await this.getContactsCollection();
      return await collection.countDocuments();
    } catch (error) {
      console.error('Error getting user count:', error);
      return 0;
    }
  }
  
  async searchUsers(query: string, limit = 50): Promise<User[]> {
    try {
      const collection = await this.getContactsCollection();
      const searchRegex = new RegExp(query, 'i');
      
      const docs = await collection.find({
        $or: [
          { '_airbyte_data.email': searchRegex },
          { '_airbyte_data.user_name': searchRegex },
          { '_airbyte_data.first_name': searchRegex },
          { '_airbyte_data.last_name': searchRegex },
          { '_airbyte_data.id': searchRegex }
        ]
      }).limit(limit).toArray();
      
      return docs.map(mapAirbyteContactToUser);
    } catch (error) {
      console.error('Error searching users:', error);
      return [];
    }
  }
  
  async getDashboardStats(): Promise<DashboardStats> {
    try {
      const totalUsers = await this.getUserCount();
      
      // For now, return basic stats - we can expand this later when we connect purchase data
      return {
        totalUsers,
        totalPurchases: 0,
        activeSegments: 0,
        totalRevenue: 0,
        userGrowth: 0,
        purchaseGrowth: 0,
        revenueGrowth: 0
      };
    } catch (error) {
      console.error('Error getting dashboard stats:', error);
      return {
        totalUsers: 0,
        totalPurchases: 0,
        activeSegments: 0,
        totalRevenue: 0,
        userGrowth: 0,
        purchaseGrowth: 0,
        revenueGrowth: 0
      };
    }
  }
}

export const airbyteContactService = new AirbyteContactService();