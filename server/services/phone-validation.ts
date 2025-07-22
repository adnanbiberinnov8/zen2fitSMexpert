/**
 * Phone Number Formatting & Validation Service
 * Implements comprehensive phone number standardization per specification
 */

// Country code mapping with expected digit counts
const COUNTRY_CODES = {
  'si': { code: '+386', digits: [8], total: 11 }, // Slovenia
  'hr': { code: '+385', digits: [8, 9], total: [11, 12] }, // Croatia
  'rs': { code: '+381', digits: [8, 9], total: [11, 12] }, // Serbia
  'ro': { code: '+40', digits: [9, 10], total: [11, 12] }, // Romania
  'ba': { code: '+387', digits: [8, 9], total: [11, 12] }, // Bosnia
  'mk': { code: '+389', digits: [8], total: 11 }, // Macedonia
  'bg': { code: '+359', digits: [8, 9], total: [11, 12] }, // Bulgaria
  'hu': { code: '+36', digits: [9], total: 11 }, // Hungary
};

type CountryCode = keyof typeof COUNTRY_CODES;

// Language to country mapping for newsletter language fallback
const LANGUAGE_TO_COUNTRY = {
  'sl': 'si', // Slovenian → Slovenia
  'sr': 'rs', // Serbian → Serbia
  'hr': 'hr', // Croatian → Croatia
  'ro': 'ro', // Romanian → Romania
  'bs': 'ba', // Bosnian → Bosnia
  'mk': 'mk', // Macedonian → Macedonia
  'bg': 'bg', // Bulgarian → Bulgaria
  'hu': 'hu', // Hungarian → Hungary
} as const;

// Phone code to country mapping
const PHONE_CODE_TO_COUNTRY: { [key: string]: string } = {
  '+386': 'si',
  '+385': 'hr',
  '+381': 'rs',
  '+40': 'ro',
  '+387': 'ba',
  '+389': 'mk',
  '+359': 'bg',
  '+36': 'hu',
};

// Interest code mappings
const INTEREST_MAPPINGS = {
  '0': 'ttWomanInterest,ttManInterest',
  '1': 'ttWomanInterest,ttManInterest',
  '2': 'ttWomanInterest',
  '3': 'ttManInterest',
  null: 'ttWomanInterest,ttManInterest',
  undefined: 'ttWomanInterest,ttManInterest',
} as const;

export interface ValidationResult {
  isValid: boolean;
  formattedPhone?: string;
  country?: string;
  smsConsent: 0 | 1;
  error?: string;
}

export interface EnrichedUserData {
  userId: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  country: string;
  smsConsent: 0 | 1;
  gdprConsent: 0 | 1;
  interest: string;
  language: string;
  dateCreated: Date;
  isUnsubscribed: 0 | 1;
  dataSourceCheck: string;
  rawData: {
    sfUserData?: any;
    sfUserProfile?: any;
    sfSitefinityProfile?: any;
  };
}

export class PhoneValidationService {
  
  /**
   * Clean phone number by removing spaces, dashes, slashes, and replacing 'O' with '0'
   */
  private cleanPhone(phone: string): string {
    if (!phone) return '';
    
    return phone
      .replace(/[\s\-\/]/g, '') // Remove spaces, dashes, slashes
      .replace(/O/g, '0') // Replace 'O' with '0'
      .trim();
  }

  /**
   * Fix common +366 bug by converting to +36
   */
  private fixPhoneBug(phone: string): string {
    return phone.replace(/^\+366/, '+36');
  }

  /**
   * Validate and format phone number according to country rules
   */
  validateAndFormatPhone(phone: string, countryCode?: string): ValidationResult {
    if (!phone) {
      return { isValid: false, smsConsent: 0, error: 'No phone provided' };
    }

    // Clean the phone number
    let cleanedPhone = this.cleanPhone(phone);
    
    // Fix +366 bug
    cleanedPhone = this.fixPhoneBug(cleanedPhone);

    // If no country code provided, try to infer from phone
    let inferredCountry = countryCode;
    
    if (!inferredCountry) {
      // Try to infer country from phone code
      for (const [code, country] of Object.entries(PHONE_CODE_TO_COUNTRY)) {
        if (cleanedPhone.startsWith(code)) {
          inferredCountry = country;
          break;
        }
      }
    }

    if (!inferredCountry) {
      return { isValid: false, smsConsent: 0, error: 'Cannot determine country for phone validation' };
    }

    const countryInfo = COUNTRY_CODES[inferredCountry as keyof typeof COUNTRY_CODES];
    if (!countryInfo) {
      return { isValid: false, smsConsent: 0, error: `Unsupported country: ${inferredCountry}` };
    }

    // Ensure phone starts with country code
    let formattedPhone = cleanedPhone;
    if (!formattedPhone.startsWith(countryInfo.code)) {
      // Add country code if missing
      formattedPhone = countryInfo.code + formattedPhone;
    }

    // Validate total length
    const totalLengths = Array.isArray(countryInfo.total) ? countryInfo.total : [countryInfo.total];
    const isValidLength = totalLengths.includes(formattedPhone.length);

    if (!isValidLength) {
      return { 
        isValid: false, 
        smsConsent: 0, 
        error: `Invalid phone length for ${inferredCountry}. Expected: ${totalLengths.join(' or ')} digits, got: ${formattedPhone.length}` 
      };
    }

    return {
      isValid: true,
      formattedPhone,
      country: inferredCountry,
      smsConsent: 1 // Valid phone = SMS consent
    };
  }

  /**
   * Enrich country code using 3-level fallback system
   */
  enrichCountryCode(
    sitefinityCountry?: string,
    newsletterLanguage?: string,
    phoneNumber?: string
  ): string | null {
    
    // Primary: Use Sitefinity profile country (if ≤2 characters)
    if (sitefinityCountry && sitefinityCountry.length <= 2) {
      return sitefinityCountry.toLowerCase();
    }

    // Secondary: Map from newsletter language
    if (newsletterLanguage) {
      const mappedCountry = LANGUAGE_TO_COUNTRY[newsletterLanguage.toLowerCase() as keyof typeof LANGUAGE_TO_COUNTRY];
      if (mappedCountry) {
        return mappedCountry;
      }
    }

    // Tertiary: Infer from phone country code
    if (phoneNumber) {
      const cleanedPhone = this.cleanPhone(phoneNumber);
      for (const [code, country] of Object.entries(PHONE_CODE_TO_COUNTRY)) {
        if (cleanedPhone.startsWith(code)) {
          return country;
        }
      }
    }

    return null; // No country could be determined
  }

  /**
   * Map interest codes according to specification
   */
  mapInterests(interestCode?: string | number): string {
    const code = String(interestCode);
    return INTEREST_MAPPINGS[code as keyof typeof INTEREST_MAPPINGS] || INTEREST_MAPPINGS.null;
  }

  /**
   * Check for spam indicators in names
   */
  isSpamName(firstName?: string, lastName?: string): boolean {
    const fullName = `${firstName || ''} ${lastName || ''}`.toLowerCase();
    return fullName.includes('http') || fullName.includes('https');
  }

  /**
   * Determine data source priority and status
   */
  determineDataSourceStatus(
    sfData?: any,
    acData?: any,
    sitefinityData?: any
  ): string {
    const hasSf = !!sfData;
    const hasAc = !!acData;
    const hasSitefinity = !!sitefinityData;

    if (hasSf && hasAc && hasSitefinity) {
      // Compare dates to determine which is newer
      const sfDate = sfData.updated_at || sfData.creation_date;
      const acDate = acData.updated_at || acData.created_at;
      
      if (sfDate && acDate) {
        return new Date(sfDate) > new Date(acDate) ? 'SF Newer' : 'AC Newer';
      }
      return 'SF + AC + Sitefinity';
    } else if (hasSf && hasSitefinity) {
      return 'SF + Sitefinity';
    } else if (hasSf && hasAc) {
      return 'SF + AC';
    } else if (hasSf) {
      return 'SF Only';
    } else if (hasAc) {
      return 'AC Only';
    } else if (hasSitefinity) {
      return 'Sitefinity Only';
    }
    
    return 'Unknown';
  }

  /**
   * Process enriched user data according to all specification requirements
   */
  processEnrichedUserData(enrichedData: any): EnrichedUserData | null {
    try {
      const sfUserData = enrichedData.sfUserData;
      const sfUserProfile = enrichedData.sfUserProfile;
      const sfSitefinityProfile = enrichedData.sfSitefinityProfile;

      // Extract basic data with priority: Sitefinity → Profile → SF User
      const firstName = sfSitefinityProfile?.first_name || sfUserProfile?.first_name || sfUserData?.first_name || '';
      const lastName = sfSitefinityProfile?.last_name || sfUserProfile?.last_name || sfUserData?.last_name || '';
      const email = sfUserData?.email || sfUserData?.user_name || '';

      // Skip if names contain spam indicators
      if (this.isSpamName(firstName, lastName)) {
        return null;
      }

      // Extract phone with validation
      const rawPhone = sfSitefinityProfile?.phone || sfUserProfile?.phone || sfUserData?.phone || '';
      
      // Enrich country code using 3-level fallback
      const countryCode = this.enrichCountryCode(
        sfSitefinityProfile?.country,
        sfUserProfile?.language || sfSitefinityProfile?.preferred_language,
        rawPhone
      );

      // Skip if country is NULL after all enrichment attempts
      if (!countryCode) {
        return null;
      }

      // Skip if country > 2 characters (spam filter)
      if (countryCode.length > 2) {
        return null;
      }

      // Validate and format phone number
      const phoneValidation = this.validateAndFormatPhone(rawPhone, countryCode);
      
      // Process interests
      const interestCode = sfSitefinityProfile?.interest_code || sfUserProfile?.interest;
      const mappedInterests = this.mapInterests(interestCode);

      // Determine language with priority
      const language = sfSitefinityProfile?.preferred_language || 
                      sfUserProfile?.language || 
                      LANGUAGE_TO_COUNTRY[countryCode as keyof typeof LANGUAGE_TO_COUNTRY] || 
                      'en';

      // GDPR Consent (from various sources)
      const gdprConsent = sfSitefinityProfile?.gdpr_consent || 
                         sfUserProfile?.newsletter_consent || 
                         sfUserData?.is_approved ? 1 : 0;

      // Date created
      const dateCreated = new Date(
        sfUserData?.creation_date || 
        sfUserProfile?.created_at || 
        sfSitefinityProfile?.created_at || 
        Date.now()
      );

      // Is unsubscribed
      const isUnsubscribed = sfUserData?.is_locked_out || 
                            sfUserProfile?.unsubscribed || 
                            sfSitefinityProfile?.unsubscribed ? 1 : 0;

      // Data source check
      const dataSourceCheck = this.determineDataSourceStatus(
        sfUserData,
        sfUserProfile, // Treating profile as AC data
        sfSitefinityProfile
      );

      return {
        userId: enrichedData._id || enrichedData.id,
        firstName,
        lastName,
        phone: phoneValidation.formattedPhone || '',
        email,
        country: countryCode,
        smsConsent: phoneValidation.smsConsent,
        gdprConsent,
        interest: mappedInterests,
        language,
        dateCreated,
        isUnsubscribed,
        dataSourceCheck,
        rawData: {
          sfUserData,
          sfUserProfile,
          sfSitefinityProfile
        }
      };

    } catch (error) {
      console.error('Error processing enriched user data:', error);
      return null;
    }
  }
}

export const phoneValidationService = new PhoneValidationService();