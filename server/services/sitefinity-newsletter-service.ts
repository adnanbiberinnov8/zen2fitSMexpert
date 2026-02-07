import { MongoClient, Db } from 'mongodb';
import { nanoid } from 'nanoid';
import { SystemJob } from '../models/SystemJob';

interface SitefinityNewsletterUser {
  _id: string;
  userId: string;
  email: string;
  emailLower: string;
  userType: 'newsletter';
  profile: {
    firstName: string;
    lastName: string;
    displayName: string;
  };
  contact: {
    phone?: string;
    phoneNormalized?: string;
  };
  address: {
    country?: string;
  };
  preferences: {
    interests?: string;
  };
  consents: {
    consent_email: boolean;
  };
  metadata: {
    source: 'sitefinity_form';
    formName: string;
    submittedOn: string;
    createdAt: string;
    updatedAt: string;
    version: string;
    tags: string[];
    enrichmentStatus: 'complete';
  };
}

interface JobProgress {
  processed: number;
  total: number;
  stage: string;
  duplicatesSkipped: number;
  invalidSkipped: number;
  errors: number;
}

const BATCH_SIZE = 10000;
const WRITE_BATCH_SIZE = 5000;
const TARGET_COLLECTION = 'all_users_newsletter_sitefinity';
const CUTOFF_DATE = new Date('2025-07-01T00:00:00Z');

// Form-specific field mappings for consent and interests
// Each form may have different field names
interface FormFieldMapping {
  consentField: string;        // Field containing consent (0/1)
  interestsField: string;      // Field containing interests (0=both, 2=women, 3=men)
}

// Field mappings based on actual form data from production
// Note: interests already come in correct format (ttWomanInterest, ttManInterest)
const FORM_FIELD_MAPPINGS: Record<string, FormFieldMapping> = {
  'airbyte_raw_sf_fm_sf_subscribeshopstest': {
    // consent: checkboxes_field_controller_2 (0/1)
    // interests: checkboxes_field_controller (already in ttManInterest format)
    consentField: 'checkboxes_field_controller_2',
    interestsField: 'checkboxes_field_controller'
  },
  'airbyte_raw_sf_fm_sf_newnewslettersubscriptionsl': {
    // consent: chckboxes_field_controller_2_0 (note: typo in original field name!)
    // interests: checkboxes_field_controller (already in correct format)
    consentField: 'chckboxes_field_controller_2_0',
    interestsField: 'checkboxes_field_controller'
  },
  'airbyte_raw_sf_fm_sf_newslettersubscription': {
    // consent: chckboxes_field_controller_2_0 (note: typo in original field name!)
    // interests: checkboxes_field_controller
    consentField: 'chckboxes_field_controller_2_0',
    interestsField: 'checkboxes_field_controller'
  },
  'airbyte_raw_sf_fm_sf_newslettersubscriptionnoecomshopssl': {
    // Assumed same structure as newslettersubscription
    consentField: 'chckboxes_field_controller_2_0',
    interestsField: 'checkboxes_field_controller'
  },
  'airbyte_raw_sf_fm_sf_newslettersubscriptionshopssl': {
    // Assumed same structure as newslettersubscription
    consentField: 'chckboxes_field_controller_2_0',
    interestsField: 'checkboxes_field_controller'
  },
  'airbyte_raw_sf_fm_sf_newslettersubscriptionbg': {
    // Assumed same structure as newslettersubscription
    consentField: 'chckboxes_field_controller_2_0',
    interestsField: 'checkboxes_field_controller'
  },
  'airbyte_raw_sf_fm_sf_newslettersubscriptionro': {
    // Assumed same structure as newslettersubscription
    consentField: 'chckboxes_field_controller_2_0',
    interestsField: 'checkboxes_field_controller'
  },
  'airbyte_raw_sf_fm_sf_ecommsubscribeshops': {
    consentField: 'checkboxes_field_controller_2',
    interestsField: 'checkboxes_field_controller'
  },
  'airbyte_raw_sf_fm_sf_newsubscriptionnoecom': {
    consentField: 'chckboxes_field_controller_2_0',
    interestsField: 'checkboxes_field_controller'
  }
};

// Interest mapping to match Sitefinity user format
// Most forms already return interests in correct format (ttWomanInterest, ttManInterest)
// But some might use numeric codes: 0/1 = both, 2 = women, 3 = men
function mapInterests(interestCode: any): string {
  if (interestCode === null || interestCode === undefined || interestCode === '') {
    return 'ttWomanInterest,ttManInterest'; // Default to both
  }
  
  const strValue = String(interestCode).trim();
  
  // If already in correct format, return as-is
  if (strValue.includes('ttWomanInterest') || strValue.includes('ttManInterest')) {
    return strValue;
  }
  
  // Map numeric codes if needed
  if (strValue === '0' || strValue === '1') return 'ttWomanInterest,ttManInterest';
  if (strValue === '2') return 'ttWomanInterest';
  if (strValue === '3') return 'ttManInterest';
  
  // Return as-is for any other value
  return strValue || 'ttWomanInterest,ttManInterest';
}

const FORM_COLLECTIONS = [
  'airbyte_raw_sf_fm_sf_newnewslettersubscriptionsl',
  'airbyte_raw_sf_fm_sf_newslettersubscription',
  'airbyte_raw_sf_fm_sf_newslettersubscriptionnoecomshopssl',
  'airbyte_raw_sf_fm_sf_newslettersubscriptionshopssl',
  'airbyte_raw_sf_fm_sf_subscribeshopstest',
  'airbyte_raw_sf_fm_sf_ecommsubscribeshops',
  'airbyte_raw_sf_fm_sf_newsubscriptionnoecom'
];

export class SitefinityNewsletterService {
  private db!: Db;
  private client: MongoClient;
  private mongoUri: string;
  private heartbeatInterval?: NodeJS.Timeout;

  constructor(mongoUri: string) {
    this.mongoUri = mongoUri;
    this.client = new MongoClient(mongoUri, {
      serverSelectionTimeoutMS: 60000,
      socketTimeoutMS: 0,
      maxPoolSize: 20,
      minPoolSize: 5,
    });
  }

  async connect(): Promise<void> {
    await this.client.connect();
    this.db = this.client.db('users');
    console.log('✅ SitefinityNewsletterService connected to MongoDB');
  }

  async disconnect(): Promise<void> {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    await this.client.close();
  }

  private startHeartbeat(jobId: string): void {
    this.heartbeatInterval = setInterval(async () => {
      try {
        await SystemJob.findByIdAndUpdate(jobId, { updatedAt: new Date() });
      } catch (e) {}
    }, 30000);
  }

  private async updateProgress(jobId: string, progress: JobProgress, estimatedTotal: number): Promise<void> {
    const pct = Math.min(99, Math.round((progress.processed / estimatedTotal) * 100));
    await SystemJob.findByIdAndUpdate(jobId, {
      progress: pct,
      currentPhase: progress.stage,
      $push: {
        logs: {
          timestamp: new Date(),
          level: 'info',
          message: `${progress.stage}: ${progress.processed} processed, ${progress.duplicatesSkipped} duplicates, ${progress.invalidSkipped} invalid`
        }
      }
    });
  }

  async generateSitefinityNewsletterUsers(jobId: string): Promise<{ success: boolean; stats: any }> {
    console.log(`🚀 Starting Sitefinity Newsletter Users generation (job ${jobId})`);
    this.startHeartbeat(jobId);
    const startTime = Date.now();

    try {

      const targetCol = this.db.collection(TARGET_COLLECTION);
      const mainCol = this.db.collection('all_users_v2');
      const loyaltyCol = this.db.collection('all_users_v2');

      console.log('📊 Creating indexes for target collection...');
      await targetCol.createIndex({ emailLower: 1 }).catch(() => {});
      await targetCol.createIndex({ 'address.country': 1 }).catch(() => {});
      await targetCol.createIndex({ 'metadata.submittedOn': -1 }).catch(() => {});
      await targetCol.createIndex({ 'metadata.formName': 1 }).catch(() => {});

      console.log('📋 Loading existing loyalty emails for deduplication...');
      const existingLoyaltyEmails = new Set<string>();
      let skip = 0;
      while (true) {
        const batch = await loyaltyCol.find({ userType: 'loyalty' }, { projection: { emailLower: 1 } })
          .skip(skip).limit(BATCH_SIZE).toArray();
        if (batch.length === 0) break;
        for (const doc of batch) existingLoyaltyEmails.add(doc.emailLower);
        skip += BATCH_SIZE;
      }
      console.log(`✅ Loaded ${existingLoyaltyEmails.size} loyalty emails for dedup`);

      console.log('📋 Loading existing Sitefinity newsletter emails...');
      const existingSFNewsletterEmails = new Set<string>();
      skip = 0;
      while (true) {
        const batch = await targetCol.find({}, { projection: { emailLower: 1 } })
          .skip(skip).limit(BATCH_SIZE).toArray();
        if (batch.length === 0) break;
        for (const doc of batch) existingSFNewsletterEmails.add(doc.emailLower);
        skip += BATCH_SIZE;
      }
      console.log(`✅ Loaded ${existingSFNewsletterEmails.size} existing Sitefinity newsletter emails`);

      const formEntryCol = this.db.collection('airbyte_raw_sf_form_entry');
      console.log('📋 Loading form entries with dates...');
      const formEntryMap = new Map<string, { submittedOn: Date; language: string }>();
      skip = 0;
      while (true) {
        const batch = await formEntryCol.find({}, { 
          projection: { '_airbyte_data.id': 1, '_airbyte_data.submitted_on': 1, '_airbyte_data.lnguage': 1 } 
        }).skip(skip).limit(BATCH_SIZE).toArray();
        if (batch.length === 0) break;
        for (const doc of batch) {
          const id = doc._airbyte_data?.id;
          const submittedOn = doc._airbyte_data?.submitted_on;
          const language = doc._airbyte_data?.lnguage;
          if (id && submittedOn) {
            formEntryMap.set(id, { 
              submittedOn: new Date(submittedOn), 
              language: language || '' 
            });
          }
        }
        skip += BATCH_SIZE;
      }
      console.log(`✅ Loaded ${formEntryMap.size} form entries`);

      let progress: JobProgress = {
        processed: 0, total: 0, stage: 'processing_forms',
        duplicatesSkipped: 0, invalidSkipped: 0, errors: 0
      };

      let batch: SitefinityNewsletterUser[] = [];
      let totalFromForms = 0;

      for (const formCollectionName of FORM_COLLECTIONS) {
        console.log(`📝 Processing form collection: ${formCollectionName}`);
        const formCol = this.db.collection(formCollectionName);

        const exists = await this.db.listCollections({ name: formCollectionName }).hasNext();
        if (!exists) {
          console.log(`⚠️ Collection ${formCollectionName} does not exist, skipping`);
          continue;
        }

        let formStats = { total: 0, noFormId: 0, noFormEntry: 0, beforeCutoff: 0, noEmail: 0, loyaltyDup: 0, sfDup: 0, invalidName: 0, added: 0 };

        skip = 0;
        while (true) {
          const formBatch = await formCol.find({}).skip(skip).limit(BATCH_SIZE).toArray();
          if (formBatch.length === 0) break;

          for (const rawForm of formBatch) {
            try {
              formStats.total++;
              const formId = rawForm._airbyte_data?.id;
              const formEntry = formId ? formEntryMap.get(formId) : null;

              if (!formId) { formStats.noFormId++; continue; }
              if (!formEntry) { formStats.noFormEntry++; continue; }
              if (formEntry.submittedOn < CUTOFF_DATE) { formStats.beforeCutoff++; continue; }

              const email = rawForm._airbyte_data?.email_text_field_controller_0;
              if (!email) { formStats.noEmail++; continue; }
              
              const emailLower = email.toLowerCase().trim();
              
              if (emailLower === 'testing@example.com') continue;
              
              if (existingLoyaltyEmails.has(emailLower)) {
                formStats.loyaltyDup++;
                progress.duplicatesSkipped++;
                continue;
              }

              if (existingSFNewsletterEmails.has(emailLower)) {
                formStats.sfDup++;
                progress.duplicatesSkipped++;
                continue;
              }

              const firstName = rawForm._airbyte_data?.text_field_controller || '';
              const lastName = rawForm._airbyte_data?.text_field_controller_1 || '';

              if (/[0-9]/.test(firstName) || /[0-9]/.test(lastName)) {
                formStats.invalidName++;
                progress.invalidSkipped++;
                continue;
              }

              let country = formEntry.language?.toLowerCase() || '';
              if (country === 'si') country = 'sl';
              if (country === 'rs') country = 'sr';

              const rawPhone = rawForm._airbyte_data?.text_field_controller_0 || '';
              
              // Get form-specific field mapping
              const fieldMapping = FORM_FIELD_MAPPINGS[formCollectionName] || {
                consentField: 'checkboxes_field_controller',
                interestsField: 'checkboxes_field_controller_0'
              };
              
              // Read consent from form-specific field (0/1)
              const rawConsent = rawForm._airbyte_data?.[fieldMapping.consentField];
              const consentEmail = rawConsent === 1 || rawConsent === '1' || rawConsent === true;
              
              // Read interests from form-specific field and map to Sitefinity format
              const rawInterests = rawForm._airbyte_data?.[fieldMapping.interestsField];
              const mappedInterests = mapInterests(rawInterests);

              const { phone, phoneNormalized } = this.formatPhone(rawPhone, country);

              const user: SitefinityNewsletterUser = {
                _id: nanoid(),
                userId: nanoid(),
                email: email.trim(),
                emailLower,
                userType: 'newsletter',
                profile: {
                  firstName: firstName.trim(),
                  lastName: lastName.trim(),
                  displayName: `${firstName.trim()} ${lastName.trim()}`.trim() || emailLower.split('@')[0]
                },
                contact: {
                  phone: phone || undefined,
                  phoneNormalized: phoneNormalized || undefined
                },
                address: {
                  country: country.toUpperCase() || undefined
                },
                preferences: {
                  interests: mappedInterests
                },
                consents: {
                  consent_email: consentEmail
                },
                metadata: {
                  source: 'sitefinity_form',
                  formName: formCollectionName.replace('airbyte_raw_sf_fm_sf_', ''),
                  submittedOn: formEntry.submittedOn.toISOString(),
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  version: '1.0',
                  tags: ['sitefinity_newsletter'],
                  enrichmentStatus: 'complete'
                }
              };

              existingSFNewsletterEmails.add(emailLower);
              batch.push(user);
              totalFromForms++;
              formStats.added++;

              if (batch.length >= WRITE_BATCH_SIZE) {
                await this.insertBatch(targetCol, batch);
                await this.insertToMainCollection(mainCol, batch);
                progress.processed += batch.length;
                batch = [];
                console.log(`  ✓ Processed ${progress.processed} users, ${progress.duplicatesSkipped} duplicates, ${progress.invalidSkipped} invalid`);
                await this.updateProgress(jobId, progress, 50000);
              }
            } catch (e) {
              progress.errors++;
            }
          }

          skip += BATCH_SIZE;
        }

        console.log(`📊 ${formCollectionName}: total=${formStats.total}, noFormId=${formStats.noFormId}, noFormEntry=${formStats.noFormEntry}, beforeCutoff=${formStats.beforeCutoff}, noEmail=${formStats.noEmail}, loyaltyDup=${formStats.loyaltyDup}, sfDup=${formStats.sfDup}, invalidName=${formStats.invalidName}, added=${formStats.added}`);
      }

      if (batch.length > 0) {
        await this.insertBatch(targetCol, batch);
        await this.insertToMainCollection(mainCol, batch);
        progress.processed += batch.length;
      }

      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);

      const duration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
      console.log(`✅ Sitefinity Newsletter generation complete: ${progress.processed} users in ${duration} minutes`);

      return {
        success: true,
        stats: {
          totalUsers: progress.processed,
          duplicatesSkipped: progress.duplicatesSkipped,
          invalidSkipped: progress.invalidSkipped,
          errors: progress.errors,
          durationMinutes: parseFloat(duration)
        }
      };
    } catch (error) {
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
      console.error('❌ Sitefinity Newsletter generation failed:', error);
      throw error;
    }
  }

  private async insertBatch(collection: any, batch: SitefinityNewsletterUser[]): Promise<void> {
    if (batch.length === 0) return;
    try {
      await collection.insertMany(batch, { ordered: false });
    } catch (error: any) {
      if (error.code !== 11000) throw error;
    }
  }

  private async insertToMainCollection(collection: any, batch: SitefinityNewsletterUser[]): Promise<void> {
    if (batch.length === 0) return;
    try {
      // Use bulkWrite with upsert to update existing records with new data
      const operations = batch.map(user => ({
        updateOne: {
          filter: { emailLower: user.emailLower },
          update: {
            $set: {
              email: user.email,
              emailLower: user.emailLower,
              userType: 'newsletter',
              'profile.firstName': user.profile.firstName,
              'profile.lastName': user.profile.lastName,
              'contact.phone': user.contact?.phone || null,
              'contact.phoneNormalized': user.contact?.phoneNormalized || null,
              'address.country': user.address?.country || null,
              'preferences.interests': user.preferences?.interests || null,
              'consents.consent_email': user.consents?.consent_email ?? true,
              'consents.consent_sms': false,
              'metadata.source': 'sitefinity_form',
              'metadata.formName': user.metadata?.formName,
              'metadata.submittedOn': user.metadata?.submittedOn,
              'metadata.updatedAt': new Date().toISOString()
            },
            $setOnInsert: {
              _id: user._id,
              'activity.totalSpentEur': 0,
              'activity.orderCount': 0,
              'metadata.createdAt': new Date().toISOString()
            }
          },
          upsert: true
        }
      }));
      await collection.bulkWrite(operations, { ordered: false });
    } catch (error: any) {
      console.error('Error in insertToMainCollection:', error.message);
    }
  }

  private formatPhone(rawPhone: string, country: string): { phone: string | null; phoneNormalized: string | null } {
    if (!rawPhone) {
      return { phone: null, phoneNormalized: null };
    }

    let phone = rawPhone
      .replace(/\s+/g, '')
      .replace(/-/g, '')
      .replace(/\//g, '')
      .replace(/O/g, '0');

    const digitsOnly = phone.replace(/[^0-9+]/g, '');
    if (digitsOnly.replace(/\+/g, '').length < 8) {
      return { phone: null, phoneNormalized: null };
    }

    if (phone.startsWith('+368')) {
      phone = '+386' + phone.substring(4);
    } else if (phone.startsWith('368') && !phone.startsWith('+')) {
      phone = '+386' + phone.substring(3);
    }

    const countryLower = country.toLowerCase();
    if ((countryLower === 'hr') && phone.startsWith('+381')) {
      phone = '+385' + phone.substring(4);
    } else if ((countryLower === 'hr') && phone.startsWith('381') && !phone.startsWith('+')) {
      phone = '+385' + phone.substring(3);
    }

    if (!phone.startsWith('+')) {
      if (/^(386|387|385|381|359|389|40|36)[0-9]/.test(phone)) {
        phone = '+' + phone;
      } else {
        const countryCodeMap: Record<string, string> = {
          'sl': '+386', 'hr': '+385', 'sr': '+381', 
          'bs': '+387', 'ba': '+387', 'ro': '+40',
          'hu': '+36', 'bg': '+359', 'mk': '+389'
        };
        const prefix = countryCodeMap[countryLower];
        if (prefix) {
          if (phone.startsWith('0')) {
            phone = prefix + phone.substring(1);
          } else {
            phone = prefix + phone;
          }
        } else {
          if (phone.startsWith('06') && phone.length === 10) {
            phone = '+381' + phone.substring(1);
          } else if (/^0[34578]/.test(phone) && phone.length >= 9 && phone.length <= 10) {
            phone = '+386' + phone.substring(1);
          } else if (phone.length >= 8 && phone.length <= 9) {
            if (phone.startsWith('0')) {
              phone = '+386' + phone.substring(1);
            } else {
              phone = '+386' + phone;
            }
          }
        }
      }
    }

    const validated = this.validatePhone(phone);
    
    return { phone: validated, phoneNormalized: validated };
  }

  private validatePhone(phone: string): string | null {
    if (!phone || !phone.startsWith('+')) return null;
    
    const digitsOnly = phone.replace(/[^0-9]/g, '');

    if (phone.startsWith('+366')) {
      const corrected = '+36' + phone.substring(4);
      if (corrected.replace(/[^0-9]/g, '').length === 11) {
        return corrected;
      }
      return null;
    }
    
    if (phone.startsWith('+386') && digitsOnly.length === 11) return phone;
    
    if (phone.startsWith('+385') && phone.length === 13 && /^\+385[9][0-9]{8}$/.test(phone)) return phone;
    
    if (phone.startsWith('+381') && (digitsOnly.length === 11 || digitsOnly.length === 12)) return phone;
    
    if (phone.startsWith('+40') && phone.length === 12 && /^\+40[27][0-9]{8}$/.test(phone)) return phone;
    
    if (phone.startsWith('+387') && phone.length === 12 && /^\+387[3-6][0-9]{7}$/.test(phone)) return phone;
    
    if (phone.startsWith('+389') && phone.length === 12 && /^\+389[2-7][0-9]{7}$/.test(phone)) return phone;
    
    if (phone.startsWith('+359') && phone.length === 13 && /^\+359[89][0-9]{8}$/.test(phone)) return phone;
    
    if (phone.startsWith('+36') && phone.length === 12 && /^\+36[1-9][0-9]{8}$/.test(phone)) return phone;

    return null;
  }
}
