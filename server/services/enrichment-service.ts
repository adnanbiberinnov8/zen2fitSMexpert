import { mongoose } from './mongodb';
import { phoneValidationService, type EnrichedUserData } from './phone-validation';
import type { User } from '@shared/schema';

export class EnrichmentService {
  private static instance: EnrichmentService;
  
  static getInstance(): EnrichmentService {
    if (!EnrichmentService.instance) {
      EnrichmentService.instance = new EnrichmentService();
    }
    return EnrichmentService.instance;
  }

  /**
   * Enriches SF users with profile and Sitefinity data
   * Follows the SQL pattern:
   * - Start from airbyte_raw_sf_users
   * - JOIN airbyte_raw_sf_user_profile ON user_id
   * - JOIN airbyte_raw_sf_sitefinity_profile ON profile ID
   */
  async enrichUsersWithSitefinityData(): Promise<User[]> {
    try {
      // Perform the aggregation to join all three collections
      const enrichedUsers = await mongoose.connection.db?.collection('airbyte_raw_sf_users').aggregate([
        // Stage 1: Match active users
        {
          $match: {
            _ab_cdc_deleted_at: { $exists: false }
          }
        },
        
        // Stage 2: Join with user profile data
        {
          $lookup: {
            from: 'airbyte_raw_sf_user_profile',
            let: { userId: '$id' },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ['$user_id', '$$userId'] },
                  _ab_cdc_deleted_at: { $exists: false }
                }
              }
            ],
            as: 'userProfile'
          }
        },
        
        // Stage 3: Join with Sitefinity profile data
        {
          $lookup: {
            from: 'airbyte_raw_sf_sitefinity_profile',
            let: { profileId: { $arrayElemAt: ['$userProfile.id', 0] } },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ['$id', '$$profileId'] },
                  _ab_cdc_deleted_at: { $exists: false }
                }
              }
            ],
            as: 'sitefinityProfile'
          }
        },
        
        // Stage 4: Project and transform data
        {
          $project: {
            _id: '$_id',
            username: '$username',
            email: '$email',
            firstName: { $ifNull: ['$first_name', { $arrayElemAt: ['$userProfile.first_name', 0] }] },
            lastName: { $ifNull: ['$last_name', { $arrayElemAt: ['$userProfile.last_name', 0] }] },
            phone: { 
              $ifNull: [
                { $arrayElemAt: ['$sitefinityProfile.phone', 0] },
                { $arrayElemAt: ['$userProfile.phone', 0] },
                '$phone'
              ]
            },
            createdAt: '$created_at',
            updatedAt: '$updated_at',
            
            // Address enrichment from Sitefinity profile
            address: {
              street: { $arrayElemAt: ['$sitefinityProfile.address', 0] },
              city: { $arrayElemAt: ['$sitefinityProfile.city', 0] },
              state: { $arrayElemAt: ['$sitefinityProfile.state', 0] },
              zipCode: { $arrayElemAt: ['$sitefinityProfile.zip_code', 0] },
              country: { 
                $ifNull: [
                  { $arrayElemAt: ['$sitefinityProfile.country', 0] },
                  { $arrayElemAt: ['$userProfile.country', 0] }
                ]
              }
            },
            
            // Preferences from multiple sources
            preferences: {
              newsletter: { 
                $ifNull: [
                  { $arrayElemAt: ['$sitefinityProfile.newsletter_subscription', 0] },
                  { $arrayElemAt: ['$userProfile.newsletter_opt_in', 0] },
                  false
                ]
              },
              marketing: {
                $ifNull: [
                  { $arrayElemAt: ['$sitefinityProfile.marketing_consent', 0] },
                  { $arrayElemAt: ['$userProfile.marketing_opt_in', 0] },
                  false
                ]
              }
            },
            
            // Raw data preservation
            rawData: {
              source: 'sf_users',
              sfUserData: '$$ROOT',
              sfUserProfile: { $arrayElemAt: ['$userProfile', 0] },
              sfSitefinityProfile: { $arrayElemAt: ['$sitefinityProfile', 0] }
            },
            
            // Enriched profile from Sitefinity
            enrichedProfile: {
              nationality: { $arrayElemAt: ['$sitefinityProfile.nationality', 0] },
              company: { $arrayElemAt: ['$sitefinityProfile.company', 0] },
              jobTitle: { $arrayElemAt: ['$sitefinityProfile.job_title', 0] },
              industry: { $arrayElemAt: ['$sitefinityProfile.industry', 0] },
              languagePreference: { $arrayElemAt: ['$sitefinityProfile.language', 0] },
              timezone: { $arrayElemAt: ['$sitefinityProfile.timezone', 0] },
              lastLoginDate: { $arrayElemAt: ['$sitefinityProfile.last_login', 0] },
              registrationSource: { $arrayElemAt: ['$sitefinityProfile.registration_source', 0] },
              verificationStatus: { $arrayElemAt: ['$sitefinityProfile.email_verified', 0] },
              marketingConsent: { $arrayElemAt: ['$sitefinityProfile.marketing_consent', 0] },
              communicationPreferences: { $arrayElemAt: ['$sitefinityProfile.communication_preferences', 0] },
              profileCompleteness: {
                $multiply: [
                  {
                    $divide: [
                      {
                        $size: {
                          $filter: {
                            input: [
                              '$first_name', '$last_name', '$email', '$phone',
                              { $arrayElemAt: ['$sitefinityProfile.phone', 0] },
                              { $arrayElemAt: ['$sitefinityProfile.country', 0] },
                              { $arrayElemAt: ['$sitefinityProfile.company', 0] }
                            ],
                            cond: { $ne: ['$$this', null] }
                          }
                        }
                      },
                      7
                    ]
                  },
                  100
                ]
              }
            }
          }
        },
        
        // Stage 5: Sort by creation date
        { $sort: { createdAt: -1 } },
        
        // Stage 6: Limit for performance
        { $limit: 1000 }
      ])?.toArray() || [];

      // Transform MongoDB documents to User objects with phone validation
      const users = enrichedUsers
        .map(doc => {
          // Process with phone validation service
          const processedData = phoneValidationService.processEnrichedUserData(doc);
          if (!processedData) return null; // Skip invalid/spam records
          
          return this.transformToUserObjectWithValidation(doc, processedData);
        })
        .filter(user => user !== null) as User[];

      return users;
      
    } catch (error) {
      console.error('Error enriching users with Sitefinity data:', error);
      throw error;
    }
  }

  /**
   * Transform MongoDB document to User object with proper date handling
   */
  private transformToUserObject(doc: any): User {
    return {
      _id: doc._id?.toString(),
      username: doc.username || '',
      email: doc.email || '',
      firstName: doc.firstName || undefined,
      lastName: doc.lastName || undefined,
      phone: doc.phone || undefined,
      address: doc.address?.street || doc.address?.city ? doc.address : undefined,
      preferences: doc.preferences,
      createdAt: doc.createdAt ? new Date(doc.createdAt) : undefined,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt) : undefined,
      rawData: doc.rawData,
      enrichedProfile: doc.enrichedProfile ? {
        ...doc.enrichedProfile,
        lastLoginDate: doc.enrichedProfile?.lastLoginDate ? new Date(doc.enrichedProfile.lastLoginDate) : undefined
      } : undefined
    };
  }

  /**
   * Transform MongoDB document with phone validation service data
   */
  private transformToUserObjectWithValidation(doc: any, validatedData: EnrichedUserData): User {
    return {
      _id: validatedData.userId,
      username: validatedData.email?.split('@')[0] || `user_${validatedData.userId}`,
      email: validatedData.email,
      firstName: validatedData.firstName || undefined,
      lastName: validatedData.lastName || undefined,
      phone: validatedData.phone || undefined,
      address: {
        street: '',
        city: '',
        state: '',
        zipCode: '',
        country: validatedData.country
      },
      preferences: {
        categories: [validatedData.interest],
        newsletter: validatedData.gdprConsent === 1,
        marketing: validatedData.smsConsent === 1
      },
      createdAt: validatedData.dateCreated,
      updatedAt: validatedData.dateCreated,
      rawData: {
        source: 'sf_enriched',
        sfUserData: validatedData.rawData.sfUserData,
        sfUserProfile: validatedData.rawData.sfUserProfile,
        sfSitefinityProfile: validatedData.rawData.sfSitefinityProfile
      },
      enrichedProfile: {
        nationality: validatedData.country,
        company: validatedData.rawData.sfSitefinityProfile?.company || undefined,
        jobTitle: validatedData.rawData.sfSitefinityProfile?.job_title || undefined,
        industry: validatedData.rawData.sfSitefinityProfile?.industry || undefined,
        languagePreference: validatedData.language,
        dataCompletenessScore: this.calculateDataCompleteness(validatedData),
        lastLoginDate: validatedData.rawData.sfUserData?.last_login_date ? 
          new Date(validatedData.rawData.sfUserData.last_login_date) : undefined,
        dataSourceCheck: validatedData.dataSourceCheck
      }
    };
  }

  /**
   * Calculate data completeness score based on available fields
   */
  private calculateDataCompleteness(data: EnrichedUserData): number {
    const fields = [
      data.firstName,
      data.lastName,
      data.email,
      data.phone,
      data.country,
      data.rawData.sfSitefinityProfile?.company,
      data.rawData.sfSitefinityProfile?.job_title
    ];
    
    const filledFields = fields.filter(field => field && field.length > 0).length;
    return Math.round((filledFields / fields.length) * 100);
  }

  /**
   * Export enriched and validated user data in the format specified
   */
  async exportEnrichedUserData(): Promise<EnrichedUserData[]> {
    try {
      const enrichedUsers = await this.enrichUsersWithSitefinityData();
      const validatedData: EnrichedUserData[] = [];

      for (const user of enrichedUsers) {
        // Extract raw data structure for phone validation service
        const rawDoc = {
          _id: user._id,
          sfUserData: user.rawData?.sfUserData,
          sfUserProfile: user.rawData?.sfUserProfile, 
          sfSitefinityProfile: user.rawData?.sfSitefinityProfile
        };

        const processedData = phoneValidationService.processEnrichedUserData(rawDoc);
        if (processedData) {
          validatedData.push(processedData);
        }
      }

      return validatedData;
    } catch (error) {
      console.error('Error exporting enriched user data:', error);
      return [];
    }
  }

  /**
   * Get enriched user by ID with full profile data
   */
  async getEnrichedUser(userId: string): Promise<User | null> {
    try {
      const result = await mongoose.connection.db?.collection('airbyte_raw_sf_users').aggregate([
        { $match: { _id: { $eq: userId }, _ab_cdc_deleted_at: { $exists: false } } },
        
        // Join with user profile
        {
          $lookup: {
            from: 'airbyte_raw_sf_user_profile',
            localField: 'id',
            foreignField: 'user_id',
            as: 'userProfile'
          }
        },
        
        // Join with Sitefinity profile
        {
          $lookup: {
            from: 'airbyte_raw_sf_sitefinity_profile',
            localField: 'userProfile.id',
            foreignField: 'id', 
            as: 'sitefinityProfile'
          }
        },
        
        // Apply same projection as above
        {
          $project: {
            _id: '$_id',
            username: '$username',
            email: '$email',
            firstName: { $ifNull: ['$first_name', { $arrayElemAt: ['$userProfile.first_name', 0] }] },
            lastName: { $ifNull: ['$last_name', { $arrayElemAt: ['$userProfile.last_name', 0] }] },
            phone: { 
              $ifNull: [
                { $arrayElemAt: ['$sitefinityProfile.phone', 0] },
                { $arrayElemAt: ['$userProfile.phone', 0] },
                '$phone'
              ]
            },
            createdAt: '$created_at',
            updatedAt: '$updated_at',
            address: {
              street: { $arrayElemAt: ['$sitefinityProfile.address', 0] },
              city: { $arrayElemAt: ['$sitefinityProfile.city', 0] },
              state: { $arrayElemAt: ['$sitefinityProfile.state', 0] },
              zipCode: { $arrayElemAt: ['$sitefinityProfile.zip_code', 0] },
              country: { 
                $ifNull: [
                  { $arrayElemAt: ['$sitefinityProfile.country', 0] },
                  { $arrayElemAt: ['$userProfile.country', 0] }
                ]
              }
            },
            preferences: {
              newsletter: { 
                $ifNull: [
                  { $arrayElemAt: ['$sitefinityProfile.newsletter_subscription', 0] },
                  { $arrayElemAt: ['$userProfile.newsletter_opt_in', 0] },
                  false
                ]
              },
              marketing: {
                $ifNull: [
                  { $arrayElemAt: ['$sitefinityProfile.marketing_consent', 0] },
                  { $arrayElemAt: ['$userProfile.marketing_opt_in', 0] },
                  false
                ]
              }
            },
            rawData: {
              source: 'sf_users',
              sfUserData: '$$ROOT',
              sfUserProfile: { $arrayElemAt: ['$userProfile', 0] },
              sfSitefinityProfile: { $arrayElemAt: ['$sitefinityProfile', 0] }
            },
            enrichedProfile: {
              nationality: { $arrayElemAt: ['$sitefinityProfile.nationality', 0] },
              company: { $arrayElemAt: ['$sitefinityProfile.company', 0] },
              jobTitle: { $arrayElemAt: ['$sitefinityProfile.job_title', 0] },
              industry: { $arrayElemAt: ['$sitefinityProfile.industry', 0] },
              languagePreference: { $arrayElemAt: ['$sitefinityProfile.language', 0] },
              timezone: { $arrayElemAt: ['$sitefinityProfile.timezone', 0] },
              lastLoginDate: { $arrayElemAt: ['$sitefinityProfile.last_login', 0] },
              registrationSource: { $arrayElemAt: ['$sitefinityProfile.registration_source', 0] },
              verificationStatus: { $arrayElemAt: ['$sitefinityProfile.email_verified', 0] },
              marketingConsent: { $arrayElemAt: ['$sitefinityProfile.marketing_consent', 0] },
              communicationPreferences: { $arrayElemAt: ['$sitefinityProfile.communication_preferences', 0] }
            }
          }
        }
      ])?.toArray() || [];
      
      return result.length > 0 ? this.transformToUserObject(result[0]) : null;
      
    } catch (error) {
      console.error('Error getting enriched user:', error);
      return null;
    }
  }
}

export const enrichmentService = EnrichmentService.getInstance();