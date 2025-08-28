import { Router } from 'express';
import { connectToMongoDB } from '../services/mongodb';

const router = Router();

// Debug endpoint to check raw newsletter user data structure
router.get('/newsletter-raw', async (req, res) => {
  try {
    const { db } = await connectToMongoDB();
    const collection = db.collection('manual_raw_contacts');
    
    // Get a few sample records to understand the structure
    const samples = await collection.find({}).limit(5).toArray();
    
    // Get field analysis
    const fieldAnalysis = {};
    samples.forEach(record => {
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
  } catch (error) {
    console.error('Error fetching debug newsletter data:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch data' });
  }
});

export default router;