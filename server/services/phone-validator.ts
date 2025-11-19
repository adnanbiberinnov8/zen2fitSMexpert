/**
 * Phone Number Validation & Correction Service for European Markets
 * 
 * Handles phone number processing for Tom Tailor's European customer data:
 * - Auto-fixes common typos in country codes
 * - Cleans and normalizes formatting
 * - Adds missing country codes based on user's country
 * - Validates against country-specific rules
 * 
 * Supported countries: Slovenia, Croatia, Serbia, Romania, Bosnia, Hungary, Bulgaria, Macedonia
 */

interface CountryCodeMapping {
  code: string;
  regex: RegExp;
  length: number; // Expected length after country code
  additionalRules?: (digits: string) => boolean;
}

// Country code mappings with validation rules
const COUNTRY_CODES: Record<string, CountryCodeMapping> = {
  SI: { // Slovenia
    code: '+386',
    regex: /^\+386(\d{8,9})$/,
    length: 8,
    additionalRules: (digits) => digits.length >= 8 && digits.length <= 9
  },
  HR: { // Croatia
    code: '+385',
    regex: /^\+385(9\d{8})$/,
    length: 9,
    additionalRules: (digits) => digits.length === 9 && digits.startsWith('9')
  },
  RS: { // Serbia
    code: '+381',
    regex: /^\+381(\d{8,9})$/,
    length: 8,
    additionalRules: (digits) => digits.length >= 8 && digits.length <= 9
  },
  RO: { // Romania
    code: '+40',
    regex: /^\+40([27]\d{8})$/,
    length: 9,
    additionalRules: (digits) => digits.length === 9 && (digits.startsWith('2') || digits.startsWith('7'))
  },
  BA: { // Bosnia
    code: '+387',
    regex: /^\+387([3-6]\d{7})$/,
    length: 8,
    additionalRules: (digits) => digits.length === 8 && /^[3-6]/.test(digits)
  },
  HU: { // Hungary
    code: '+36',
    regex: /^\+36(\d{9})$/,
    length: 9,
    additionalRules: (digits) => digits.length === 9
  },
  BG: { // Bulgaria
    code: '+359',
    regex: /^\+359([89]\d{8})$/,
    length: 9,
    additionalRules: (digits) => digits.length === 9 && /^[89]/.test(digits)
  },
  MK: { // Macedonia
    code: '+389',
    regex: /^\+389([2-7]\d{7})$/,
    length: 8,
    additionalRules: (digits) => digits.length === 8 && /^[2-7]/.test(digits)
  }
};

/**
 * Cleans phone number by:
 * - Removing spaces, dashes, slashes, parentheses
 * - Replacing letter O with digit 0
 * - Trimming whitespace
 */
function cleanPhoneNumber(phone: string): string {
  return phone
    .trim()
    .replace(/[\s\-\/\(\)]/g, '') // Remove spaces, dashes, slashes, parentheses
    .replace(/O/gi, '0'); // Replace letter O with digit 0
}

/**
 * Fixes common typos in country codes:
 * - +368 → +386 (Slovenia)
 * - +381 → +385 (when country is Croatia)
 */
function fixCommonTypos(phone: string, country?: string): string {
  let corrected = phone;
  
  // Fix +368 → +386 (Slovenia)
  if (corrected.startsWith('+368')) {
    corrected = '+386' + corrected.slice(4);
  }
  
  // Fix +381 → +385 (only when country is Croatia)
  if (country?.toUpperCase() === 'HR' && corrected.startsWith('+381')) {
    corrected = '+385' + corrected.slice(4);
  }
  
  return corrected;
}

/**
 * Adds country code if missing based on user's country field
 */
function addCountryCodeIfMissing(phone: string, country?: string): string {
  // Already has country code
  if (phone.startsWith('+')) {
    return phone;
  }
  
  // Get country code mapping
  const countryUpper = country?.toUpperCase();
  if (!countryUpper || !COUNTRY_CODES[countryUpper]) {
    return phone; // Unknown country, can't add code
  }
  
  const mapping = COUNTRY_CODES[countryUpper];
  
  // Remove leading 0 if present (common in local format)
  const digits = phone.startsWith('0') ? phone.slice(1) : phone;
  
  return `${mapping.code}${digits}`;
}

/**
 * Validates phone number against country-specific rules
 */
function validatePhoneNumber(phone: string, country?: string): boolean {
  // Must have a country code
  if (!phone.startsWith('+')) {
    return false;
  }
  
  // Try to match against each country's regex
  for (const [countryCode, mapping] of Object.entries(COUNTRY_CODES)) {
    const match = phone.match(mapping.regex);
    if (match) {
      const digits = match[1];
      
      // Apply additional rules if defined
      if (mapping.additionalRules) {
        return mapping.additionalRules(digits);
      }
      
      return true;
    }
  }
  
  return false;
}

export interface PhoneValidationResult {
  valid: boolean;
  formatted?: string;
  original: string;
  typoFixed?: boolean;
  countryCodeAdded?: boolean;
}

/**
 * Main validation function that processes and validates phone numbers
 * 
 * @param phone - Raw phone number from user data
 * @param country - User's country code (e.g., 'SI', 'HR', 'RO')
 * @returns Validation result with formatted phone if valid, or undefined if invalid
 */
export function validateAndFormatPhone(
  phone: string | null | undefined,
  country?: string | null
): PhoneValidationResult | null {
  // No phone provided
  if (!phone || typeof phone !== 'string' || phone.trim() === '') {
    return null;
  }
  
  const original = phone;
  let processed = phone;
  let typoFixed = false;
  let countryCodeAdded = false;
  
  // Step 1: Clean the phone number
  processed = cleanPhoneNumber(processed);
  
  // Step 2: Fix common typos
  const beforeTypoFix = processed;
  processed = fixCommonTypos(processed, country || undefined);
  typoFixed = processed !== beforeTypoFix;
  
  // Step 3: Add country code if missing
  const beforeCountryCode = processed;
  processed = addCountryCodeIfMissing(processed, country || undefined);
  countryCodeAdded = processed !== beforeCountryCode;
  
  // Step 4: Validate the final phone number
  const valid = validatePhoneNumber(processed, country || undefined);
  
  if (!valid) {
    return {
      valid: false,
      original,
      typoFixed,
      countryCodeAdded
    };
  }
  
  return {
    valid: true,
    formatted: processed,
    original,
    typoFixed,
    countryCodeAdded
  };
}

/**
 * Batch process phone numbers and return statistics
 */
export interface PhoneValidationStats {
  total: number;
  valid: number;
  invalid: number;
  typosFixed: number;
  countryCodesAdded: number;
}

export function validatePhoneBatch(
  phones: Array<{ phone: string | null; country?: string | null }>
): { results: Array<PhoneValidationResult | null>; stats: PhoneValidationStats } {
  const results = phones.map(({ phone, country }) => 
    validateAndFormatPhone(phone, country)
  );
  
  const stats: PhoneValidationStats = {
    total: phones.length,
    valid: 0,
    invalid: 0,
    typosFixed: 0,
    countryCodesAdded: 0
  };
  
  results.forEach(result => {
    if (!result) {
      stats.invalid++;
      return;
    }
    
    if (result.valid) {
      stats.valid++;
    } else {
      stats.invalid++;
    }
    
    if (result.typoFixed) {
      stats.typosFixed++;
    }
    
    if (result.countryCodeAdded) {
      stats.countryCodesAdded++;
    }
  });
  
  return { results, stats };
}
