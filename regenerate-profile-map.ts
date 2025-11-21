import { MongoClient } from 'mongodb';

async function regenerateProfileMap() {
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  
  const usersDb = client.db('users');
  
  console.log('\n🔄 REGENERATING PROFILE_MAP WITH 3-TABLE JOIN...\n');
  
  // Drop old profile_map
  try {
    await usersDb.collection('profile_map').drop();
    console.log('✅ Dropped old profile_map collection');
  } catch (e) {
    console.log('⚠️  No existing profile_map to drop');
  }
  
  // Create indexes for performance
  console.log('\n📊 Creating indexes for join performance...');
  await usersDb.collection('airbyte_raw_sf_user_profile').createIndex({ '_airbyte_data.id': 1 });
  await usersDb.collection('airbyte_raw_sf_user_profile').createIndex({ '_airbyte_data.user_id': 1 });
  await usersDb.collection('airbyte_raw_sf_users').createIndex({ '_airbyte_data.id': 1 });
  console.log('✅ Indexes created');
  
  const startTime = Date.now();
  
  const pipeline = [
    {
      $match: {
        '_airbyte_data': { $exists: true, $ne: null },
        '_airbyte_data.id': { $exists: true, $ne: null }
      }
    },
    // Step 1: Join to user_profile to get user_id
    {
      $lookup: {
        from: 'airbyte_raw_sf_user_profile',
        let: { profileId: { $toUpper: '$_airbyte_data.id' } },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: [{ $toUpper: '$_airbyte_data.id' }, '$$profileId']
              }
            }
          },
          { $limit: 1 }
        ],
        as: 'userProfile'
      }
    },
    { $unwind: { path: '$userProfile', preserveNullAndEmptyArrays: true } },
    // Step 2: Join to users to get email
    {
      $lookup: {
        from: 'airbyte_raw_sf_users',
        let: { userId: { $toUpper: '$userProfile._airbyte_data.user_id' } },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: [{ $toUpper: '$_airbyte_data.id' }, '$$userId']
              }
            }
          },
          { $limit: 1 }
        ],
        as: 'user'
      }
    },
    { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
    // Step 3: Project final structure
    {
      $project: {
        _id: { $toUpper: '$_airbyte_data.id' },
        firstName: '$_airbyte_data.first_name',
        lastName: '$_airbyte_data.last_name', 
        phone: '$_airbyte_data.phone',
        birthday: '$_airbyte_data.birthday',
        gender: '$_airbyte_data.gender',
        interests: '$_airbyte_data.interests',
        country: '$_airbyte_data.country',
        
        // All consent fields from sitefinityProfile
        consent: '$_airbyte_data.consent',
        consentSms: '$_airbyte_data.consent_sms',
        consentEmail: '$_airbyte_data.consent_email',
        consentPromocijaEmail: '$_airbyte_data.consent_promocija_email',
        consentPromocijaSms: '$_airbyte_data.consent_promocija_sms',
        consentPonudaEmail: '$_airbyte_data.consent_ponuda_email',
        consentPonudaSms: '$_airbyte_data.consent_ponuda_sms',
        
        // Get email from joined user table
        normalizedEmail: { 
          $toLower: { 
            $ifNull: ['$user._airbyte_data.email', ''] 
          } 
        },
        rawProfile: '$_airbyte_data',
        syncedAt: '$_airbyte_emitted_at'
      }
    },
    // Only keep profiles that have a valid email
    {
      $match: {
        normalizedEmail: { $ne: '' }
      }
    },
    {
      $out: 'profile_map'
    }
  ];
  
  console.log('\n🚀 Running 3-table join aggregation...');
  console.log('This may take several minutes for ~98K records...\n');
  
  await usersDb.collection('airbyte_raw_sf_sitefinity_profile')
    .aggregate(pipeline, { 
      allowDiskUse: true,
      maxTimeMS: 600000 // 10 minutes
    })
    .toArray();
  
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  
  // Create indexes on profile_map
  await usersDb.collection('profile_map').createIndex({ '_id': 1 });
  await usersDb.collection('profile_map').createIndex({ 'normalizedEmail': 1 });
  
  const profileCount = await usersDb.collection('profile_map').countDocuments();
  const withEmailCount = await usersDb.collection('profile_map').countDocuments({ 
    normalizedEmail: { $exists: true, $ne: '' } 
  });
  
  console.log(`\n✅ PROFILE MAP REGENERATED SUCCESSFULLY!`);
  console.log(`   Total profiles: ${profileCount}`);
  console.log(`   With valid emails: ${withEmailCount}`);
  console.log(`   Elapsed time: ${elapsed}s`);
  
  // Sample a few to verify
  const samples = await usersDb.collection('profile_map')
    .find({ normalizedEmail: { $ne: '' } })
    .limit(5)
    .toArray();
  
  console.log(`\n   Sample emails:`, samples.map((s: any) => s.normalizedEmail));
  console.log(`   Sample names:`, samples.map((s: any) => `${s.firstName} ${s.lastName}`));
  
  await client.close();
}

regenerateProfileMap().catch(console.error);
