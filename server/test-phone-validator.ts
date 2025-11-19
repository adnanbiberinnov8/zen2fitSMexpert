/**
 * Test Phone Validator Service
 * 
 * Tests phone number validation and correction for European markets
 */

import { validateAndFormatPhone } from './services/phone-validator';

console.log('🧪 Testing Phone Validator Service\n');
console.log('='.repeat(80));

interface TestCase {
  name: string;
  phone: string;
  country: string;
  expectedValid: boolean;
  expectedPhone?: string;
  shouldFixTypo?: boolean;
  shouldAddCountryCode?: boolean;
}

const testCases: TestCase[] = [
  // Slovenia (+386) tests
  {
    name: 'Slovenia - Valid phone with country code',
    phone: '+38640123456',
    country: 'SI',
    expectedValid: true,
    expectedPhone: '+38640123456'
  },
  {
    name: 'Slovenia - Missing country code',
    phone: '040123456',
    country: 'SI',
    expectedValid: true,
    expectedPhone: '+38640123456',
    shouldAddCountryCode: true
  },
  {
    name: 'Slovenia - Typo +368 → +386',
    phone: '+36840123456',
    country: 'SI',
    expectedValid: true,
    expectedPhone: '+38640123456',
    shouldFixTypo: true
  },
  {
    name: 'Slovenia - With spaces and dashes',
    phone: '+386 40-123-456',
    country: 'SI',
    expectedValid: true,
    expectedPhone: '+38640123456'
  },
  {
    name: 'Slovenia - Letter O instead of 0',
    phone: '+3864O123456',
    country: 'SI',
    expectedValid: true,
    expectedPhone: '+38640123456'
  },
  {
    name: 'Slovenia - Invalid (too short)',
    phone: '+3864012',
    country: 'SI',
    expectedValid: false
  },

  // Croatia (+385) tests
  {
    name: 'Croatia - Valid phone with country code',
    phone: '+385912345678',
    country: 'HR',
    expectedValid: true,
    expectedPhone: '+385912345678'
  },
  {
    name: 'Croatia - Typo +381 → +385',
    phone: '+381912345678',
    country: 'HR',
    expectedValid: true,
    expectedPhone: '+385912345678',
    shouldFixTypo: true
  },
  {
    name: 'Croatia - Missing country code',
    phone: '0912345678',
    country: 'HR',
    expectedValid: true,
    expectedPhone: '+385912345678',
    shouldAddCountryCode: true
  },
  {
    name: 'Croatia - Invalid (does not start with 9)',
    phone: '+385812345678',
    country: 'HR',
    expectedValid: false
  },

  // Romania (+40) tests
  {
    name: 'Romania - Valid phone starting with 7',
    phone: '+40712345678',
    country: 'RO',
    expectedValid: true,
    expectedPhone: '+40712345678'
  },
  {
    name: 'Romania - Valid phone starting with 2',
    phone: '+40212345678',
    country: 'RO',
    expectedValid: true,
    expectedPhone: '+40212345678'
  },
  {
    name: 'Romania - Missing country code',
    phone: '0712345678',
    country: 'RO',
    expectedValid: true,
    expectedPhone: '+40712345678',
    shouldAddCountryCode: true
  },
  {
    name: 'Romania - Invalid (starts with 5)',
    phone: '+40512345678',
    country: 'RO',
    expectedValid: false
  },

  // Serbia (+381) tests
  {
    name: 'Serbia - Valid phone',
    phone: '+38163123456',
    country: 'RS',
    expectedValid: true,
    expectedPhone: '+38163123456'
  },
  {
    name: 'Serbia - Missing country code',
    phone: '063123456',
    country: 'RS',
    expectedValid: true,
    expectedPhone: '+38163123456',
    shouldAddCountryCode: true
  },

  // Bosnia (+387) tests
  {
    name: 'Bosnia - Valid phone starting with 6',
    phone: '+38761234567',
    country: 'BA',
    expectedValid: true,
    expectedPhone: '+38761234567'
  },
  {
    name: 'Bosnia - Invalid (starts with 2)',
    phone: '+38721234567',
    country: 'BA',
    expectedValid: false
  },

  // Hungary (+36) tests
  {
    name: 'Hungary - Valid phone',
    phone: '+36201234567',
    country: 'HU',
    expectedValid: true,
    expectedPhone: '+36201234567'
  },

  // Bulgaria (+359) tests
  {
    name: 'Bulgaria - Valid phone starting with 8',
    phone: '+359812345678',
    country: 'BG',
    expectedValid: true,
    expectedPhone: '+359812345678'
  },
  {
    name: 'Bulgaria - Valid phone starting with 9',
    phone: '+359912345678',
    country: 'BG',
    expectedValid: true,
    expectedPhone: '+359912345678'
  },
  {
    name: 'Bulgaria - Invalid (starts with 7)',
    phone: '+359712345678',
    country: 'BG',
    expectedValid: false
  },

  // Macedonia (+389) tests
  {
    name: 'Macedonia - Valid phone starting with 7',
    phone: '+38971234567',
    country: 'MK',
    expectedValid: true,
    expectedPhone: '+38971234567'
  },
  {
    name: 'Macedonia - Invalid (starts with 8)',
    phone: '+38981234567',
    country: 'MK',
    expectedValid: false
  },

  // Edge cases
  {
    name: 'Edge - Empty phone',
    phone: '',
    country: 'SI',
    expectedValid: false
  },
  {
    name: 'Edge - Null phone',
    phone: null as any,
    country: 'SI',
    expectedValid: false
  },
  {
    name: 'Edge - Unknown country',
    phone: '+38640123456',
    country: 'XX',
    expectedValid: true,
    expectedPhone: '+38640123456'
  }
];

let passed = 0;
let failed = 0;

testCases.forEach((test, index) => {
  console.log(`\n${index + 1}. ${test.name}`);
  console.log(`   Input: "${test.phone}" (${test.country})`);
  
  const result = validateAndFormatPhone(test.phone, test.country);
  
  if (test.expectedValid) {
    // Should be valid
    if (result && result.valid && result.formatted === test.expectedPhone) {
      console.log(`   ✅ PASS - Valid: ${result.formatted}`);
      if (test.shouldFixTypo && !result.typoFixed) {
        console.log(`   ⚠️  WARNING - Expected typo to be fixed`);
        failed++;
      } else if (test.shouldAddCountryCode && !result.countryCodeAdded) {
        console.log(`   ⚠️  WARNING - Expected country code to be added`);
        failed++;
      } else {
        if (result.typoFixed) console.log(`   🔧 Typo fixed`);
        if (result.countryCodeAdded) console.log(`   📍 Country code added`);
        passed++;
      }
    } else {
      console.log(`   ❌ FAIL - Expected valid: ${test.expectedPhone}`);
      console.log(`   Got:`, result);
      failed++;
    }
  } else {
    // Should be invalid
    if (!result || !result.valid) {
      console.log(`   ✅ PASS - Correctly rejected as invalid`);
      passed++;
    } else {
      console.log(`   ❌ FAIL - Expected invalid but got valid: ${result.formatted}`);
      failed++;
    }
  }
});

console.log('\n' + '='.repeat(80));
console.log(`\n📊 Test Results: ${passed} passed, ${failed} failed out of ${testCases.length} total`);

if (failed === 0) {
  console.log('🎉 All tests passed!\n');
  process.exit(0);
} else {
  console.log('❌ Some tests failed\n');
  process.exit(1);
}
