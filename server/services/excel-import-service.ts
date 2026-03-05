import ExcelJS from 'exceljs';
import { db } from '../db';
import { usersTable, systemJobsTable, type SystemJobRecord } from '@shared/pg-schema';
import { type ExcelImportConfig } from '@shared/schema';
import { nanoid } from 'nanoid';
import { eq, sql } from 'drizzle-orm';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[\d\s\-()]{7,20}$/;

/** Extract plain text from ExcelJS cell values (handles hyperlinks, richText, formulas) */
function cellToString(value: any): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') return String(value).trim();
  // ExcelJS hyperlink: { text: '...', hyperlink: '...' }
  if ('text' in value) return String(value.text).trim();
  // ExcelJS richText: { richText: [{ text: '...' }, ...] }
  if ('richText' in value && Array.isArray(value.richText)) {
    return value.richText.map((r: any) => r.text || '').join('').trim();
  }
  // ExcelJS formula result
  if ('result' in value) return cellToString(value.result);
  // ExcelJS error value
  if ('error' in value) return '';
  // ExcelJS shared formula
  if ('sharedFormula' in value) return cellToString(value.result ?? '');
  // Last resort: try JSON, or extract any string-like property
  try {
    const str = JSON.stringify(value);
    return str === '{}' ? '' : str;
  } catch {
    return '';
  }
}

class ExcelImportService {
  /**
   * Parse an Excel file buffer and return headers, sample rows, and total row count.
   */
  async parseFile(buffer: Buffer): Promise<{ headers: string[]; sampleRows: any[][]; totalRows: number }> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);

    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new Error('No worksheet found in the Excel file');
    }

    const headers: string[] = [];
    const firstRow = worksheet.getRow(1);
    firstRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      headers[colNumber - 1] = cellToString(cell.value) || `Column ${colNumber}`;
    });

    const sampleRows: any[][] = [];
    let totalRows = 0;

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return; // skip header
      totalRows++;
      if (sampleRows.length < 5) {
        const rowData: any[] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          rowData[colNumber - 1] = cellToString(cell.value);
        });
        sampleRows.push(rowData);
      }
    });

    return { headers, sampleRows, totalRows };
  }

  /**
   * Return the list of mappable user fields.
   */
  getAvailableUserFields(): Array<{ field: string; label: string; required: boolean }> {
    return [
      { field: 'email', label: 'Email', required: true },
      { field: 'firstName', label: 'First Name', required: false },
      { field: 'lastName', label: 'Last Name', required: false },
      { field: 'phone', label: 'Phone', required: false },
      { field: 'userType', label: 'User Type', required: false },
      { field: 'country', label: 'Country', required: false },
      { field: 'city', label: 'City', required: false },
      { field: 'language', label: 'Language', required: false },
      { field: 'source', label: 'Source', required: false },
      { field: 'consentEmail', label: 'Email Consent', required: false },
      { field: 'consentSms', label: 'SMS Consent', required: false },
      { field: 'consent', label: 'General Consent', required: false },
      { field: 'tags', label: 'Tags', required: false },
      { field: 'dateOfBirth', label: 'Date of Birth', required: false },
    ];
  }

  /**
   * Start an import job: create the SystemJob record and begin processing in the background.
   */
  async startImport(config: ExcelImportConfig, buffer: Buffer): Promise<string> {
    const jobId = nanoid();

    await db.insert(systemJobsTable).values({
      id: jobId,
      jobType: 'excel_import',
      status: 'processing',
      progress: 0,
      totalItems: 0,
      processedItems: 0,
      logs: [{ timestamp: new Date().toISOString(), level: 'info', message: 'Import job created' }],
      startedAt: new Date(),
    });

    // Fire and forget - process in the background
    this.processImport(jobId, config, buffer).catch((err) => {
      console.error(`[ExcelImport] Unhandled error in job ${jobId}:`, err);
    });

    return jobId;
  }

  /**
   * Process the import: parse the file, map columns, insert/update users in batches.
   */
  async processImport(jobId: string, config: ExcelImportConfig, buffer: Buffer): Promise<void> {
    let imported = 0;
    let skipped = 0;
    let errors = 0;
    let duplicates = 0;

    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);

      const worksheet = workbook.worksheets[0];
      if (!worksheet) {
        throw new Error('No worksheet found in the Excel file');
      }

      // Build header index from first row
      const headers: string[] = [];
      const firstRow = worksheet.getRow(1);
      firstRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        headers[colNumber - 1] = cellToString(cell.value);
      });

      // Collect all data rows (convert all cells to plain strings/values upfront)
      const rows: any[][] = [];
      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber === 1) return;
        const rowData: any[] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          // Preserve Date objects for dateOfBirth, convert everything else to string
          rowData[colNumber - 1] = cell.value instanceof Date ? cell.value : cellToString(cell.value);
        });
        rows.push(rowData);
      });

      const totalRows = rows.length;

      // Update total items on the job
      await db
        .update(systemJobsTable)
        .set({ totalItems: totalRows })
        .where(eq(systemJobsTable.id, jobId));

      await this.addLog(jobId, 'info', `Starting import of ${totalRows} rows`);

      // Reverse mapping: excelColumn -> userField
      const columnToField: Record<string, string> = {};
      for (const [excelCol, userField] of Object.entries(config.columnMapping)) {
        columnToField[excelCol] = userField;
      }

      // Process in batches of 100
      const BATCH_SIZE = 100;
      for (let i = 0; i < totalRows; i += BATCH_SIZE) {
        // Check if job was cancelled
        const currentJob = await this.getJob(jobId);
        if (currentJob?.status === 'cancelled') {
          await this.addLog(jobId, 'warning', 'Import cancelled by user');
          return;
        }

        const batch = rows.slice(i, i + BATCH_SIZE);
        const insertRecords: any[] = [];

        for (const row of batch) {
          try {
            const mapped: Record<string, any> = {};

            // Map columns to user fields
            for (const [excelCol, userField] of Object.entries(columnToField)) {
              const colIndex = headers.indexOf(excelCol);
              if (colIndex === -1) continue;

              let rawValue = row[colIndex];
              if (rawValue === undefined || rawValue === null) continue;

              // Handle special fields
              switch (userField) {
                case 'consentEmail':
                case 'consentSms':
                case 'consent':
                  mapped[userField] = toBool(rawValue);
                  break;
                case 'tags': {
                  const tagStr = cellToString(rawValue);
                  mapped[userField] = tagStr
                    ? tagStr.split(',').map((t: string) => t.trim()).filter(Boolean)
                    : [];
                  break;
                }
                case 'dateOfBirth':
                  if (rawValue instanceof Date) {
                    mapped[userField] = rawValue;
                  } else {
                    const parsed = new Date(cellToString(rawValue));
                    if (!isNaN(parsed.getTime())) {
                      mapped[userField] = parsed;
                    }
                  }
                  break;
                default:
                  mapped[userField] = cellToString(rawValue);
              }
            }

            // Validate email
            const email = mapped.email;
            if (!email || !EMAIL_REGEX.test(email)) {
              const rowIdx = i + batch.indexOf(row) + 2; // +2 for 1-indexed + header row
              await this.addLog(jobId, 'warning', `Row ${rowIdx} skipped: invalid or missing email "${email || '(empty)'}"`);
              skipped++;
              continue;
            }

            const emailLower = email.toLowerCase();

            // Validate phone if mapped
            if (mapped.phone && !PHONE_REGEX.test(mapped.phone)) {
              delete mapped.phone; // remove invalid phone but still import the row
            }

            // Build the insert record
            const record: Record<string, any> = {
              id: nanoid(),
              email,
              emailLower,
              userType: mapped.userType || config.userType || 'cold',
              source: mapped.source || config.source || 'excel_import',
              consent: mapped.consent ?? config.defaultConsent ?? false,
              consentEmail: mapped.consentEmail ?? config.defaultConsent ?? false,
              consentSms: mapped.consentSms ?? false,
              createdAt: new Date(),
              updatedAt: new Date(),
            };

            // Add optional fields
            if (mapped.firstName) record.firstName = mapped.firstName;
            if (mapped.lastName) record.lastName = mapped.lastName;
            if (mapped.phone) record.phone = mapped.phone;
            if (mapped.country) record.country = mapped.country;
            if (mapped.city) record.city = mapped.city;
            if (mapped.language) record.language = mapped.language;
            if (mapped.dateOfBirth) record.dateOfBirth = mapped.dateOfBirth;
            if (mapped.tags) record.tags = mapped.tags;

            insertRecords.push(record);
          } catch (rowErr: any) {
            errors++;
          }
        }

        // Bulk insert with conflict handling
        if (insertRecords.length > 0) {
          try {
            if (config.updateExisting) {
              // Build the set clause dynamically from the mapped fields
              const updateFields: Record<string, any> = {
                updatedAt: new Date(),
              };
              // Update all user-facing mapped fields on conflict
              const mappedUserFields = Object.values(columnToField);
              const updatableColumns: Record<string, any> = {
                firstName: sql`EXCLUDED.first_name`,
                lastName: sql`EXCLUDED.last_name`,
                phone: sql`EXCLUDED.phone`,
                userType: sql`EXCLUDED.user_type`,
                country: sql`EXCLUDED.country`,
                city: sql`EXCLUDED.city`,
                language: sql`EXCLUDED.language`,
                source: sql`EXCLUDED.source`,
                consentEmail: sql`EXCLUDED.consent_email`,
                consentSms: sql`EXCLUDED.consent_sms`,
                consent: sql`EXCLUDED.consent`,
                tags: sql`EXCLUDED.tags`,
                dateOfBirth: sql`EXCLUDED.date_of_birth`,
              };

              for (const field of mappedUserFields) {
                if (field !== 'email' && updatableColumns[field]) {
                  updateFields[field] = updatableColumns[field];
                }
              }

              const result = await db
                .insert(usersTable)
                .values(insertRecords)
                .onConflictDoUpdate({
                  target: usersTable.emailLower,
                  set: updateFields,
                });

              imported += insertRecords.length;
            } else if (config.skipDuplicates) {
              const result = await db
                .insert(usersTable)
                .values(insertRecords)
                .onConflictDoNothing({ target: usersTable.emailLower });

              // We count all as imported; actual duplicates are hard to distinguish without returning
              // Use a heuristic: query how many were actually inserted vs total
              imported += insertRecords.length;
            } else {
              await db.insert(usersTable).values(insertRecords);
              imported += insertRecords.length;
            }
          } catch (batchErr: any) {
            errors += insertRecords.length;
            await this.addLog(jobId, 'error', `Batch insert error: ${batchErr.message}`);
          }
        }

        // Update progress
        const processedSoFar = Math.min(i + BATCH_SIZE, totalRows);
        const progress = Math.round((processedSoFar / totalRows) * 100);
        await db
          .update(systemJobsTable)
          .set({
            processedItems: processedSoFar,
            progress,
            updatedAt: new Date(),
          })
          .where(eq(systemJobsTable.id, jobId));
      }

      // Completed
      await this.addLog(jobId, 'info', `Import completed: ${imported} imported, ${skipped} skipped, ${errors} errors`);
      await db
        .update(systemJobsTable)
        .set({
          status: 'completed',
          progress: 100,
          processedItems: totalRows,
          result: { imported, skipped, errors, duplicates },
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(systemJobsTable.id, jobId));
    } catch (err: any) {
      console.error(`[ExcelImport] Job ${jobId} failed:`, err);
      await this.addLog(jobId, 'error', `Import failed: ${err.message}`);
      await db
        .update(systemJobsTable)
        .set({
          status: 'failed',
          error: err.message,
          result: { imported, skipped, errors, duplicates },
          updatedAt: new Date(),
        })
        .where(eq(systemJobsTable.id, jobId));
    }
  }

  /**
   * Get a system job by ID.
   */
  async getJob(jobId: string): Promise<SystemJobRecord | undefined> {
    const [job] = await db
      .select()
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, jobId));
    return job;
  }

  /**
   * Cancel a running import job.
   */
  async cancelJob(jobId: string): Promise<void> {
    await db
      .update(systemJobsTable)
      .set({
        status: 'cancelled',
        updatedAt: new Date(),
      })
      .where(eq(systemJobsTable.id, jobId));
  }

  /**
   * Append a log entry to the job's logs JSONB array.
   */
  private async addLog(jobId: string, level: string, message: string): Promise<void> {
    const entry = { timestamp: new Date().toISOString(), level, message };
    await db
      .update(systemJobsTable)
      .set({
        logs: sql`COALESCE(${systemJobsTable.logs}, '[]'::jsonb) || ${JSON.stringify([entry])}::jsonb`,
        updatedAt: new Date(),
      })
      .where(eq(systemJobsTable.id, jobId));
  }
}

/**
 * Convert various truthy representations to boolean.
 */
function toBool(value: any): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const str = cellToString(value).toLowerCase();
  return ['true', '1', 'yes', 'y', 'da'].includes(str);
}

export const excelImportService = new ExcelImportService();
