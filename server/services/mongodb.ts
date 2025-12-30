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
let connectionPromise: Promise<void> | null = null;

export function isMongoConnected(): boolean {
  return isConnected && mongoose.connection.readyState === 1;
}

// Serialized connection promise that includes readiness check
let readyPromise: Promise<void> | null = null;

export async function ensureMongoConnection(): Promise<void> {
  // If already connected and ready, return immediately
  if (isConnected && mongoose.connection.readyState === 1) {
    return;
  }
  
  // If connection+readiness is in progress, wait for that promise
  // This serializes all concurrent callers to wait on the same promise
  if (readyPromise) {
    try {
      await readyPromise;
      // After waiting, verify we're actually connected
      if (mongoose.connection.readyState === 1) {
        return;
      }
      // If not connected, fall through to create new connection attempt
    } catch (e) {
      // Previous connection attempt failed, fall through to try again
    }
  }
  
  // Create a serialized promise for connection + readiness
  // Store locally first to avoid race between assignment and await
  const connectPromise = (async () => {
    try {
      // Start the connection
      await connectToMongoDB();
      
      // Wait for readyState to be 1 (connected) with timeout
      const maxWait = 10000;
      const startTime = Date.now();
      while (mongoose.connection.readyState !== 1 && Date.now() - startTime < maxWait) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      
      if (mongoose.connection.readyState !== 1) {
        throw new Error('MongoDB connection not ready after waiting');
      }
    } catch (error) {
      // Clear promise on error so next caller can retry
      if (readyPromise === connectPromise) {
        readyPromise = null;
      }
      throw error;
    }
  })();
  
  // Store the promise for other concurrent callers
  readyPromise = connectPromise;
  
  // Wait for connection
  await connectPromise;
  
  // Keep readyPromise set (don't clear on success) so concurrent callers
  // can still reference it until connection state check passes
}

export async function connectToMongoDB(): Promise<void> {
  if (isConnected && mongoose.connection.readyState === 1) {
    return;
  }

  try {
    connectionPromise = (async () => {
      await mongoose.connect(MONGODB_URI, {
        // Optimized connection settings to reduce usage warnings
        maxPoolSize: 5, // Reduced from 10 to minimize connections
        minPoolSize: 1, // Maintain minimum connections
        maxIdleTimeMS: 30000, // Close idle connections after 30s
        serverSelectionTimeoutMS: 10000, // Increased for cold starts
        socketTimeoutMS: 45000,
        // Enable connection pooling optimizations
        bufferCommands: false, // Disable mongoose buffering
        // Optimize for performance
        heartbeatFrequencyMS: 10000, // Check connection every 10s
        retryWrites: true,
      });
    })();
    
    await connectionPromise;
    isConnected = true;
    connectionPromise = null;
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
