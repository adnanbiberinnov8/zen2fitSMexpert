import { mongoose } from './mongodb';
import type { User, DashboardStats } from '@shared/schema';

// Map Airbyte contact data to User schema
function mapAirbyteContactToUser(airbyteDoc: any): User {
  const data = airbyteDoc._airbyte_data;
  
  return {
    _id: airbyteDoc._id,
    username: data.email?.split('@')[0] || `user_${airbyteDoc._id}`,
    email: data.email || '',
    firstName: data.firstName || '',
    lastName: data.lastName || '',
    phone: data.phone || '',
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
      newsletter: true,
      marketing: false
    },
    createdAt: new Date(airbyteDoc._airbyte_emitted_at || Date.now()),
    updatedAt: new Date(airbyteDoc._airbyte_emitted_at || Date.now())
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
      // Find the largest contacts collection
      const collections = await mongoose.connection.db.listCollections().toArray();
      const contactCollections = collections.filter(col => col.name.includes('contact'));
      
      // Use the airbyte_tmp_etd_contacts collection we found with 495k documents
      this.contactsCollection = mongoose.connection.db.collection('airbyte_tmp_etd_contacts');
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
      const doc = await collection.findOne({ '_airbyte_data.email': email });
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
          { '_airbyte_data.firstName': searchRegex },
          { '_airbyte_data.lastName': searchRegex },
          { '_airbyte_data.phone': searchRegex }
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
        totalEvents: 0,
        totalPurchases: 0,
        totalRevenue: 0,
        activeSegments: 0,
        recentActivity: []
      };
    } catch (error) {
      console.error('Error getting dashboard stats:', error);
      return {
        totalUsers: 0,
        totalEvents: 0,
        totalPurchases: 0,
        totalRevenue: 0,
        activeSegments: 0,
        recentActivity: []
      };
    }
  }
}

export const airbyteContactService = new AirbyteContactService();