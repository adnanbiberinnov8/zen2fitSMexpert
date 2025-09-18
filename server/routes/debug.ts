import { Router } from 'express';
import { connectToMongoDB } from '../services/mongodb';

const router = Router();

// Security check for production (architect recommendation)
router.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({ 
      success: false, 
      error: 'Debug endpoints disabled in production for data protection' 
    });
  }
  next();
});

// Debug endpoint to check raw newsletter user data structure
router.get('/newsletter-raw', async (req, res) => {
  try {
    const mongoConnection = await connectToMongoDB();
    if (!mongoConnection || !mongoConnection.db) {
      throw new Error('Failed to connect to MongoDB');
    }
    
    const db = mongoConnection.db;
    const collection = db.collection('manual_raw_contacts');
    
    // Get a few sample records to understand the structure
    const samples = await collection.find({}).limit(5).toArray();
    
    // Get field analysis
    const fieldAnalysis: Record<string, any> = {};
    samples.forEach((record: any) => {
      Object.keys(record).forEach(key => {
        if (!fieldAnalysis[key]) {
          fieldAnalysis[key] = {
            type: typeof record[key],
            sampleValues: new Set()
          };
        }
        fieldAnalysis[key].sampleValues.add(String(record[key]).substring(0, 50));
      });
    });
    
    // Convert Sets to arrays for JSON serialization
    Object.keys(fieldAnalysis).forEach(key => {
      fieldAnalysis[key].sampleValues = Array.from(fieldAnalysis[key].sampleValues);
    });
    
    res.json({
      success: true,
      data: {
        totalRecords: await collection.countDocuments(),
        sampleRecords: samples,
        fieldAnalysis
      }
    });
  } catch (error: any) {
    console.error('Error fetching debug newsletter data:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch data' });
  }
});

// Debug endpoint to check raw sf_sitefinity_profile data structure
router.get('/sf-profile-raw', async (req, res) => {
  try {
    const mongoConnection = await connectToMongoDB();
    if (!mongoConnection || !mongoConnection.db) {
      throw new Error('Failed to connect to MongoDB');
    }
    
    const db = mongoConnection.db;
    const collection = db.collection('airbyte_raw_sf_sitefinity_profile');
    
    // Get a few sample records to understand the structure
    const samples = await collection.find({}).limit(5).toArray();
    
    // Get field analysis
    const fieldAnalysis: Record<string, any> = {};
    samples.forEach((record: any) => {
      Object.keys(record).forEach(key => {
        if (!fieldAnalysis[key]) {
          fieldAnalysis[key] = {
            type: typeof record[key],
            sampleValues: new Set()
          };
        }
        fieldAnalysis[key].sampleValues.add(String(record[key]).substring(0, 50));
      });
    });
    
    // Convert Sets to arrays for JSON serialization
    Object.keys(fieldAnalysis).forEach(key => {
      fieldAnalysis[key].sampleValues = Array.from(fieldAnalysis[key].sampleValues);
    });
    
    res.json({
      success: true,
      data: {
        totalRecords: await collection.countDocuments(),
        sampleRecords: samples,
        fieldAnalysis
      }
    });
  } catch (error: any) {
    console.error('Error fetching debug sf profile data:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch data' });
  }
});

export default router;