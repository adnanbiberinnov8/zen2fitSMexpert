/**
 * Production authentication diagnostic script
 * Run this to check if platform users exist and MongoDB is configured correctly
 */
import mongoose from 'mongoose';
import { PlatformUserModel } from './models/PlatformUser';

async function checkProductionAuth() {
  try {
    console.log('🔍 Checking production authentication setup...\n');

    // Check environment variables
    console.log('📋 Environment Variables:');
    console.log(`   NODE_ENV: ${process.env.NODE_ENV}`);
    console.log(`   MONGODB_URI: ${process.env.MONGODB_URI ? '✅ Set' : '❌ Not set'}`);
    console.log(`   DATABASE_URL: ${process.env.DATABASE_URL ? '✅ Set' : '❌ Not set'}`);
    console.log(`   SESSION_SECRET: ${process.env.SESSION_SECRET ? '✅ Set' : '⚠️  Using default'}`);
    
    const mongoUrl = process.env.MONGODB_URI || process.env.DATABASE_URL;
    if (!mongoUrl) {
      console.error('\n❌ ERROR: No MongoDB connection string found!');
      console.error('   Please set MONGODB_URI or DATABASE_URL environment variable');
      process.exit(1);
    }

    console.log(`\n   Using MongoDB URL: ${mongoUrl.replace(/\/\/[^:]+:[^@]+@/, '//***:***@')}`);

    // Connect to MongoDB
    console.log('\n🔌 Connecting to MongoDB...');
    await mongoose.connect(mongoUrl);
    console.log('✅ Connected to MongoDB\n');

    // Check if platform users exist
    console.log('👥 Checking platform users:');
    const adminUser = await PlatformUserModel.findOne({ username: 'admin' });
    const brunoUser = await PlatformUserModel.findOne({ username: 'bruno' });

    console.log(`   admin: ${adminUser ? '✅ Found' : '❌ Not found'}`);
    if (adminUser) {
      console.log(`      - ID: ${adminUser._id}`);
      console.log(`      - Email: ${adminUser.email}`);
      console.log(`      - Role: ${adminUser.role}`);
      console.log(`      - Last Login: ${adminUser.lastLogin || 'Never'}`);
    }

    console.log(`   bruno: ${brunoUser ? '✅ Found' : '❌ Not found'}`);
    if (brunoUser) {
      console.log(`      - ID: ${brunoUser._id}`);
      console.log(`      - Email: ${brunoUser.email}`);
      console.log(`      - Role: ${brunoUser.role}`);
      console.log(`      - Last Login: ${brunoUser.lastLogin || 'Never'}`);
    }

    // Check total platform users
    const totalUsers = await PlatformUserModel.countDocuments();
    console.log(`\n   Total platform users: ${totalUsers}`);

    // Check session store
    console.log('\n🗄️  Checking session store:');
    const db = mongoose.connection.db;
    const sessions = await db?.collection('sessions').countDocuments();
    console.log(`   Active sessions: ${sessions || 0}`);

    if (!adminUser || !brunoUser) {
      console.log('\n⚠️  WARNING: Platform users are missing!');
      console.log('   This might explain why login is failing.');
      console.log('   Run the seed script to create them:');
      console.log('   tsx server/seed-platform-users.ts\n');
    }

    console.log('\n✅ Diagnostic complete');
    await mongoose.disconnect();
  } catch (error: any) {
    console.error('\n❌ Error during diagnostic:', error.message);
    console.error(error);
    process.exit(1);
  }
}

checkProductionAuth();
