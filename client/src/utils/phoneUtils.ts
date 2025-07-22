// Phone number formatting and validation utilities
// Based on user-provided phone formatting specifications

export interface PhoneNumberInfo {
  formatted: string;
  international: string;
  countryCode: string;
  isValid: boolean;
  originalFormat: string;
}

// Country code mappings for common formats
const COUNTRY_CODES: Record<string, string> = {
  'ro': '+40',    // Romania
  'sr': '+381',   // Serbia  
  'us': '+1',     // United States
  'uk': '+44',    // United Kingdom
  'de': '+49',    // Germany
  'fr': '+33',    // France
  'it': '+39',    // Italy
  'es': '+34',    // Spain
  'pl': '+48',    // Poland
  'hu': '+36',    // Hungary
  'bg': '+359',   // Bulgaria
  'hr': '+385',   // Croatia
  'si': '+386',   // Slovenia
  'sk': '+421',   // Slovakia
  'cz': '+420',   // Czech Republic
};

/**
 * Format phone number to international standard
 * Converts various formats to +CountryCode XXXXXXXXX
 */
export function formatPhoneToInternational(phone: string, countryCode?: string): PhoneNumberInfo {
  if (!phone) {
    return {
      formatted: '',
      international: '',
      countryCode: '',
      isValid: false,
      originalFormat: phone
    };
  }

  const originalFormat = phone;
  let cleaned = phone.replace(/[^\d+]/g, ''); // Remove all non-digit characters except +
  
  // Handle different input formats
  let formattedPhone = '';
  let detectedCountryCode = '';
  let isValid = false;

  // Case 1: Already has + prefix (international format)
  if (cleaned.startsWith('+')) {
    formattedPhone = cleaned;
    // Extract country code (1-4 digits after +)
    const match = cleaned.match(/^\+(\d{1,4})/);
    if (match) {
      detectedCountryCode = `+${match[1]}`;
      isValid = cleaned.length >= 8; // Minimum valid international number length
    }
  }
  // Case 2: Starts with 00 (European international format)
  else if (cleaned.startsWith('00')) {
    const withoutPrefix = cleaned.substring(2);
    formattedPhone = `+${withoutPrefix}`;
    // Extract country code
    const match = withoutPrefix.match(/^(\d{1,4})/);
    if (match) {
      detectedCountryCode = `+${match[1]}`;
      isValid = withoutPrefix.length >= 6;
    }
  }
  // Case 3: Local format with country context
  else if (countryCode && COUNTRY_CODES[countryCode.toLowerCase()]) {
    const prefix = COUNTRY_CODES[countryCode.toLowerCase()];
    // Remove leading 0 if present (common in European local formats)
    const localNumber = cleaned.startsWith('0') ? cleaned.substring(1) : cleaned;
    formattedPhone = `${prefix}${localNumber}`;
    detectedCountryCode = prefix;
    isValid = localNumber.length >= 6;
  }
  // Case 4: Unknown format - try to detect common patterns
  else {
    // Try to detect by length and common patterns
    if (cleaned.length === 10 && !cleaned.startsWith('0')) {
      // Likely US number
      formattedPhone = `+1${cleaned}`;
      detectedCountryCode = '+1';
      isValid = true;
    } else if (cleaned.length >= 8 && cleaned.length <= 15) {
      // Keep as-is but mark as potentially invalid
      formattedPhone = cleaned;
      isValid = false;
    } else {
      formattedPhone = cleaned;
      isValid = false;
    }
  }

  // Format for display (add spaces for readability)
  const displayFormatted = formatForDisplay(formattedPhone);

  return {
    formatted: displayFormatted,
    international: formattedPhone,
    countryCode: detectedCountryCode,
    isValid,
    originalFormat
  };
}

/**
 * Format phone number for display with spaces
 */
function formatForDisplay(phone: string): string {
  if (!phone) return '';
  
  // Remove + and spaces for processing
  const cleaned = phone.replace(/[^+\d]/g, '');
  
  if (cleaned.startsWith('+')) {
    const withoutPlus = cleaned.substring(1);
    
    // Common formatting patterns by country code
    if (withoutPlus.startsWith('1')) {
      // US/Canada: +1 XXX XXX XXXX
      const match = withoutPlus.match(/^1(\d{3})(\d{3})(\d{4})$/);
      if (match) return `+1 ${match[1]} ${match[2]} ${match[3]}`;
    } else if (withoutPlus.startsWith('40')) {
      // Romania: +40 XXX XXX XXX
      const match = withoutPlus.match(/^40(\d{3})(\d{3})(\d{3})$/);
      if (match) return `+40 ${match[1]} ${match[2]} ${match[3]}`;
    } else if (withoutPlus.startsWith('381')) {
      // Serbia: +381 XX XXX XXXX
      const match = withoutPlus.match(/^381(\d{2})(\d{3})(\d{4})$/);
      if (match) return `+381 ${match[1]} ${match[2]} ${match[3]}`;
    }
    
    // Generic international format: +CC XXX XXX XXX
    if (withoutPlus.length >= 8) {
      const countryCode = withoutPlus.substring(0, withoutPlus.length >= 10 ? 2 : 1);
      const number = withoutPlus.substring(countryCode.length);
      
      // Split number into groups of 3
      const groups = number.match(/.{1,3}/g) || [];
      return `+${countryCode} ${groups.join(' ')}`;
    }
  }
  
  return phone;
}

/**
 * Validate phone number
 */
export function isValidPhoneNumber(phone: string, countryCode?: string): boolean {
  const info = formatPhoneToInternational(phone, countryCode);
  return info.isValid;
}

/**
 * Get phone number info with validation
 */
export function getPhoneNumberInfo(phone: string, countryCode?: string): PhoneNumberInfo {
  return formatPhoneToInternational(phone, countryCode);
}