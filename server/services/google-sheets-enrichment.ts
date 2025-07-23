import { PostgresUserService } from "./postgres-user-service";

export interface EnrichmentResult {
  enrichedCount: number;
  phoneEnrichedCount: number;
  countryEnrichedCount: number;
  errors: string[];
}

export class GoogleSheetsEnrichmentService {
  private postgresUserService: PostgresUserService;

  constructor() {
    this.postgresUserService = new PostgresUserService();
  }

  async enrichUsers(csvData: string): Promise<EnrichmentResult> {
    const result: EnrichmentResult = {
      enrichedCount: 0,
      phoneEnrichedCount: 0,
      countryEnrichedCount: 0,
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

      console.log('📊 CSV Header Analysis:', {
        header,
        indices: { firstNameIndex, lastNameIndex, phoneIndex, emailIndex, countryIndex }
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

          // Find user by email in PostgreSQL
          const existingUser = await this.postgresUserService.getUserByEmail(email);
          
          if (existingUser) {
            let updated = false;
            const updateData: any = {};

            // Update phone if available and user doesn't have one
            if (phone && phone !== '' && !existingUser.phone) {
              updateData.phone = phone;
              result.phoneEnrichedCount++;
              updated = true;
            }

            // Update country if available and user doesn't have one
            if (country && country !== '' && (!existingUser.address?.country)) {
              updateData.address = {
                ...existingUser.address,
                country: country
              };
              result.countryEnrichedCount++;
              updated = true;
            }

            // Update first/last name if available and user doesn't have them
            if (firstName && firstName !== '' && !existingUser.firstName) {
              updateData.firstName = firstName;
              updated = true;
            }

            if (lastName && lastName !== '' && !existingUser.lastName) {
              updateData.lastName = lastName;
              updated = true;
            }

            // Perform update if we have data to update
            if (updated) {
              await this.postgresUserService.updateUser(existingUser.id, updateData);
              result.enrichedCount++;
              
              console.log(`✅ Enriched user ${email} with:`, {
                phone: updateData.phone || 'unchanged',
                country: updateData.address?.country || 'unchanged',
                firstName: updateData.firstName || 'unchanged',
                lastName: updateData.lastName || 'unchanged'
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