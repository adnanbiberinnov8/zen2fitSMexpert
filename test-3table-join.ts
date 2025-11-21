import { MongoClient } from 'mongodb';

async function test3TableJoin() {
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  
  const usersDb = client.db('users');
  
  console.log('\n🧪 TESTING 3-TABLE JOIN...\n');
  
  // Test the join on a small sample first
  const testPipeline = [
    {
      $match: {
        '_airbyte_data': { $exists: true, $ne: null },
        '_airbyte_data.id': { $exists: true, $ne: null }
      }
    },
    { $limit: 5 }, // Test with 5 records first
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
    // Step 3: Project to see what we got
    {
      $project: {
        profileId: '$_airbyte_data.id',
        userProfileId: '$userProfile._airbyte_data.id',
        userId: '$userProfile._airbyte_data.user_id',
        email: '$user._airbyte_data.email',
        firstName: '$_airbyte_data.first_name',
        lastName: '$_airbyte_data.last_name',
        hasUserProfile: { $cond: [{ $ifNull: ['$userProfile', false] }, true, false] },
        hasUser: { $cond: [{ $ifNull: ['$user', false] }, true, false] }
      }
    }
  ];
  
  console.log('Testing 3-table join with 5 sample records...\n');
  const results = await usersDb.collection('airbyte_raw_sf_sitefinity_profile')
    .aggregate(testPipeline, { allowDiskUse: true })
    .toArray();
  
  console.log(`Got ${results.length} results:\n`);
  results.forEach((r, i) => {
    console.log(`${i + 1}. Profile ${r.profileId}`);
    console.log(`   Has userProfile join: ${r.hasUserProfile}`);
    console.log(`   Has user join: ${r.hasUser}`);
    console.log(`   Email: ${r.email || '(null)'}`);
    console.log(`   Name: ${r.firstName} ${r.lastName}`);
    console.log('');
  });
  
  const withEmail = results.filter(r => r.email).length;
  console.log(`✅ ${withEmail}/${results.length} records have email after 3-table join`);
  
  await client.close();
}

test3TableJoin().catch(console.error);
