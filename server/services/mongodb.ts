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

  try {
    await mongoose.connect(MONGODB_URI, {
      // Optimized connection settings to reduce usage warnings
      maxPoolSize: 5, // Reduced from 10 to minimize connections
      minPoolSize: 1, // Maintain minimum connections
      maxIdleTimeMS: 30000, // Close idle connections after 30s
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      // Enable connection pooling optimizations
      bufferCommands: true, // Allow buffering queries until connection is ready
      // Optimize for performance
      heartbeatFrequencyMS: 10000, // Check connection every 10s
      retryWrites: true,
    });
    
    isConnected = true;
    console.log('Connected to MongoDB Atlas with optimized settings');
    
    // Handle connection events
    mongoose.connection.on('error', (error) => {
      console.error('MongoDB connection error:', error);
      isConnected = false;
    });

    mongoose.connection.on('disconnected', () => {
      console.log('MongoDB disconnected');
      isConnected = false;
    });

    // Graceful cleanup on process exit
    process.on('SIGINT', async () => {
      await mongoose.connection.close();
      console.log('MongoDB connection closed through app termination');
      process.exit(0);
    });

  } catch (error) {
    console.error('Error connecting to MongoDB:', error);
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
