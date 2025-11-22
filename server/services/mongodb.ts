import mongoose from 'mongoose';

// Extract the connection string and ensure we connect to the 'users' database
let MONGODB_URI = process.env.MONGODB_URI || process.env.DATABASE_URL || 'mongodb://localhost:27017/cdp';

// If the URI doesn't specify a database or specifies 'test', change it to 'users'
if (MONGODB_URI.includes('mongodb')) {
  const parts = MONGODB_URI.split('/');
  if (parts.length > 3) {
    // Replace the database name with 'users'
    parts[parts.length - 1] = 'users' + (parts[parts.length - 1].includes('?') ? '?' + parts[parts.length - 1].split('?')[1] : '');
    MONGODB_URI = parts.join('/');
  } else {
    // Add database name if not present
    MONGODB_URI = MONGODB_URI.endsWith('/') ? MONGODB_URI + 'users' : MONGODB_URI + '/users';
  }
}

let isConnected = false;

export async function connectToMongoDB(): Promise<void> {
  if (isConnected) {
    return;
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const maskedUri = MONGODB_URI.replace(/\/\/[^:]+:[^@]+@/, '//***:***@');
  
  console.log(`🔌 Connecting to MongoDB (${isProduction ? 'PRODUCTION' : 'DEVELOPMENT'})...`);
  console.log(`   URI: ${maskedUri}`);

  try {
    await mongoose.connect(MONGODB_URI, {
      // Optimized connection settings to reduce usage warnings
      maxPoolSize: 5, // Reduced from 10 to minimize connections
      minPoolSize: 1, // Maintain minimum connections
      maxIdleTimeMS: 30000, // Close idle connections after 30s
      serverSelectionTimeoutMS: isProduction ? 30000 : 5000, // Longer timeout for production
      socketTimeoutMS: 45000,
      connectTimeoutMS: isProduction ? 30000 : 10000, // Longer connection timeout for production
      // Enable connection pooling optimizations
      bufferCommands: true, // Allow buffering queries until connection is ready
      // Optimize for performance
      heartbeatFrequencyMS: 10000, // Check connection every 10s
      retryWrites: true,
    });
    
    isConnected = true;
    console.log(`✅ Connected to MongoDB successfully (${isProduction ? 'PRODUCTION' : 'DEVELOPMENT'})`);
    
    // Handle connection events
    mongoose.connection.on('error', (error) => {
      console.error('❌ MongoDB connection error:', error);
      isConnected = false;
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('⚠️  MongoDB disconnected');
      isConnected = false;
    });

    // Graceful cleanup on process exit
    process.on('SIGINT', async () => {
      await mongoose.connection.close();
      console.log('MongoDB connection closed through app termination');
      process.exit(0);
    });

  } catch (error: any) {
    console.error('❌ FAILED to connect to MongoDB:', error.message);
    if (error.reason) {
      console.error('   Reason:', error.reason);
    }
    if (isProduction) {
      console.error('   Production MongoDB troubleshooting:');
      console.error('   1. Verify MONGODB_URI secret is correct');
      console.error('   2. Check MongoDB Atlas Network Access allows Replit IPs');
      console.error('   3. Ensure database user has correct permissions');
    }
    isConnected = false;
    throw error;
  }
}

export async function disconnectFromMongoDB(): Promise<void> {
  if (isConnected) {
    await mongoose.disconnect();
    isConnected = false;
    console.log('Disconnected from MongoDB');
  }
}

export { mongoose };
