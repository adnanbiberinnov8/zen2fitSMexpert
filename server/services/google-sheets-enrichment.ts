import { PostgresUserService } from "./postgres-user-service";

export interface EnrichmentResult {
  enrichedCount: number;
  phoneEnrichedCount: number;
  countryEnrichedCount: number;
  interestEnrichedCount: number;
  consentEnrichedCount: number;
  errors: string[];
}

export class GoogleSheetsEnrichmentService {
  private postgresUserService: PostgresUserService;

  constructor() {
    this.postgresUserService = new PostgresUserService();
  }

  async enrichUsers(csvData: string, overrideExisting: boolean = false): Promise<EnrichmentResult> {
    const result: EnrichmentResult = {
      enrichedCount: 0,
      phoneEnrichedCount: 0,
      countryEnrichedCount: 0,
      interestEnrichedCount: 0,
      consentEnrichedCount: 0,
      errors: []
    };

    try {
      // Parse CSV data
      const lines = csvData.trim().split('\n');
      if (lines.length < 2) {
        throw new Error('CSV data must contain at least a header and one data row');
      }

      // Get header row and find column indices
      const header = lines[0].split(',').map(col => col.trim().replace(/"/g, ''));
      const firstNameIndex = header.findIndex(col => col.toLowerCase().includes('first'));
      const lastNameIndex = header.findIndex(col => col.toLowerCase().includes('last'));
      const phoneIndex = header.findIndex(col => col.toLowerCase().includes('phone'));
      const emailIndex = header.findIndex(col => col.toLowerCase().includes('email'));
      const countryIndex = header.findIndex(col => col.toLowerCase().includes('country'));
      const interestIndex = header.findIndex(col => col.toLowerCase().includes('interest'));
      const smsConsentIndex = header.findIndex(col => col.toLowerCase().includes('sms') && col.toLowerCase().includes('consent'));
      const gdprConsentIndex = header.findIndex(col => col.toLowerCase().includes('gdpr') && col.toLowerCase().includes('consent'));
      const unsubscribedIndex = header.findIndex(col => col.toLowerCase().includes('unsubscribe'));

      console.log('📊 CSV Header Analysis:', {
        header,
        indices: { 
          firstNameIndex, lastNameIndex, phoneIndex, emailIndex, countryIndex,
          interestIndex, smsConsentIndex, gdprConsentIndex, unsubscribedIndex
        }
      });

      if (emailIndex === -1) {
        throw new Error('Email column not found in CSV data');
      }

      // Process each data row
      for (let i = 1; i < lines.length; i++) {
        try {
          const row = lines[i].split(',').map(col => col.trim().replace(/"/g, ''));
          
          // Skip empty rows
          if (row.length < header.length || !row[emailIndex]) {
            continue;
          }

          const email = row[emailIndex].toLowerCase();
          const firstName = firstNameIndex >= 0 ? row[firstNameIndex] : null;
          const lastName = lastNameIndex >= 0 ? row[lastNameIndex] : null;
          const phone = phoneIndex >= 0 ? row[phoneIndex] : null;
          const country = countryIndex >= 0 ? row[countryIndex] : null;
          const interest = interestIndex >= 0 ? row[interestIndex] : null;
          const smsConsent = smsConsentIndex >= 0 ? row[smsConsentIndex] : null;
          const gdprConsent = gdprConsentIndex >= 0 ? row[gdprConsentIndex] : null;
          const isUnsubscribed = unsubscribedIndex >= 0 ? row[unsubscribedIndex] : null;

          // Find user by email in PostgreSQL
          const existingUser = await this.postgresUserService.findUserByEmail(email);
          
          if (existingUser) {
            let updated = false;
            const updateData: any = {};

            // Update phone if available and (user doesn't have one OR override mode)
            if (phone && phone !== '' && (!existingUser.phone || overrideExisting)) {
              updateData.phone = phone;
              result.phoneEnrichedCount++;
              updated = true;
            }

            // Update country if available and (user doesn't have one OR override mode)
            if (country && country !== '' && (!existingUser.address?.country || overrideExisting)) {
              updateData.address = {
                ...existingUser.address,
                country: country
              };
              result.countryEnrichedCount++;
              updated = true;
            }

            // Update first/last name if available and (user doesn't have them OR override mode)
            if (firstName && firstName !== '' && (!existingUser.firstName || overrideExisting)) {
              updateData.firstName = firstName;
              updated = true;
            }

            if (lastName && lastName !== '' && (!existingUser.lastName || overrideExisting)) {
              updateData.lastName = lastName;
              updated = true;
            }

            // Update interest if available
            if (interest && interest !== '' && interest !== 'null') {
              if (!existingUser.interests || overrideExisting) {
                updateData.interests = overrideExisting ? [interest] : [interest];
                result.interestEnrichedCount++;
                updated = true;
              } else if (!existingUser.interests.includes(interest)) {
                updateData.interests = [...existingUser.interests, interest];
                result.interestEnrichedCount++;
                updated = true;
              }
            }

            // Update consent preferences if available
            const currentPrefs = existingUser.preferences || {};
            let prefsUpdated = false;

            if (smsConsent && smsConsent !== '' && smsConsent !== 'null') {
              const smsConsentBool = smsConsent.toLowerCase() === 'true' || smsConsent === '1' || smsConsent.toLowerCase() === 'yes';
              if (currentPrefs.sms !== smsConsentBool || overrideExisting) {
                if (!updateData.preferences) updateData.preferences = { ...currentPrefs };
                updateData.preferences.sms = smsConsentBool;
                prefsUpdated = true;
              }
            }

            if (gdprConsent && gdprConsent !== '' && gdprConsent !== 'null') {
              const gdprConsentBool = gdprConsent.toLowerCase() === 'true' || gdprConsent === '1' || gdprConsent.toLowerCase() === 'yes';
              if (currentPrefs.marketing !== gdprConsentBool || overrideExisting) {
                if (!updateData.preferences) updateData.preferences = { ...currentPrefs };
                updateData.preferences.marketing = gdprConsentBool;
                prefsUpdated = true;
              }
            }

            if (isUnsubscribed && isUnsubscribed !== '' && isUnsubscribed !== 'null') {
              const unsubscribedBool = isUnsubscribed.toLowerCase() === 'true' || isUnsubscribed === '1' || isUnsubscribed.toLowerCase() === 'yes';
              if (currentPrefs.newsletter === unsubscribedBool || overrideExisting) { // If unsubscribed = true, newsletter should be false
                if (!updateData.preferences) updateData.preferences = { ...currentPrefs };
                updateData.preferences.newsletter = !unsubscribedBool;
                prefsUpdated = true;
              }
            }

            if (prefsUpdated) {
              result.consentEnrichedCount++;
              updated = true;
            }

            // Perform update if we have data to update
            if (updated) {
              await this.postgresUserService.updateUser(existingUser.id, updateData);
              result.enrichedCount++;
              
              console.log(`✅ ${overrideExisting ? 'Overrode' : 'Enriched'} user ${email} with:`, {
                phone: updateData.phone || 'unchanged',
                country: updateData.address?.country || 'unchanged',
                firstName: updateData.firstName || 'unchanged',
                lastName: updateData.lastName || 'unchanged',
                interests: updateData.interests || 'unchanged',
                preferences: updateData.preferences || 'unchanged'
              });
            }
          }
        } catch (rowError) {
          const errorMsg = `Error processing row ${i}: ${rowError instanceof Error ? rowError.message : String(rowError)}`;
          console.error(errorMsg);
          result.errors.push(errorMsg);
        }
      }

      console.log(`🎉 Google Sheets enrichment complete:`, result);
      return result;

    } catch (error) {
      const errorMsg = `Google Sheets enrichment failed: ${error instanceof Error ? error.message : String(error)}`;
      console.error(errorMsg);
      result.errors.push(errorMsg);
      throw new Error(errorMsg);
    }
  }
}