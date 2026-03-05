import { Router, Request, Response } from 'express';
import { db } from '../db';
import { optOutsTable, systemJobsTable } from '@shared/pg-schema';
import { eq, desc, like, and, sql, inArray } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';

const router = Router();

const optOutSchema = z.object({
  email: z.string().email(),
  country: z.string().optional().default(''),
  source: z.string().min(1),
  optedOutAt: z.string().optional(),
});

router.get('/', async (req: Request, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const search = req.query.search as string || '';
    const country = req.query.country as string || '';
    const source = req.query.source as string || '';

    const conditions: any[] = [];
    if (search) {
      const searchLower = search.toLowerCase().trim();
      conditions.push(like(optOutsTable.emailLower, `${searchLower}%`));
    }
    if (country) {
      conditions.push(eq(optOutsTable.country, country));
    }
    if (source) {
      conditions.push(eq(optOutsTable.source, source));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [totalResult] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(optOutsTable)
      .where(whereClause);
    const total = totalResult.count;

    const optOuts = await db
      .select()
      .from(optOutsTable)
      .where(whereClause)
      .orderBy(desc(optOutsTable.optedOutAt))
      .offset((page - 1) * limit)
      .limit(limit);

    const sourcesResult = await db
      .selectDistinct({ source: optOutsTable.source })
      .from(optOutsTable);
    const sources = sourcesResult.map(r => r.source).filter(Boolean);

    const countriesResult = await db
      .selectDistinct({ country: optOutsTable.country })
      .from(optOutsTable);
    const countries = countriesResult.map(r => r.country).filter(Boolean);

    res.json({
      success: true,
      data: optOuts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      filters: {
        sources,
        countries,
      }
    });
  } catch (error: any) {
    console.error('Error fetching opt-outs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const parsed = optOutSchema.parse(req.body);
    const emailLower = parsed.email.toLowerCase().trim();

    const [optOut] = await db
      .insert(optOutsTable)
      .values({
        id: nanoid(),
        email: emailLower,
        emailLower,
        country: parsed.country || '',
        source: parsed.source,
        optedOutAt: parsed.optedOutAt ? new Date(parsed.optedOutAt) : new Date(),
      })
      .returning();

    res.json({ success: true, data: optOut });
  } catch (error: any) {
    // Handle unique constraint violation
    if (error.code === '23505') {
      res.status(400).json({ success: false, error: 'Email already exists in opt-outs' });
    } else {
      console.error('Error creating opt-out:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  }
});

router.post('/import', async (req: Request, res: Response) => {
  try {
    const { records } = req.body;

    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, error: 'No records provided' });
    }

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const record of records) {
      try {
        const email = (record.email || '').toLowerCase().trim();
        if (!email || !email.includes('@')) {
          skipped++;
          continue;
        }

        await db
          .insert(optOutsTable)
          .values({
            id: nanoid(),
            email,
            emailLower: email,
            country: record.country || '',
            source: record.source || 'import',
            optedOutAt: record.optedOutAt ? new Date(record.optedOutAt) : new Date(),
          })
          .onConflictDoNothing({ target: optOutsTable.emailLower });

        imported++;
      } catch (err: any) {
        if (err.code !== '23505') {
          errors.push(`${record.email}: ${err.message}`);
        }
        skipped++;
      }
    }

    res.json({
      success: true,
      imported,
      skipped,
      total: records.length,
      errors: errors.slice(0, 10),
    });
  } catch (error: any) {
    console.error('Error importing opt-outs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/export', async (req: Request, res: Response) => {
  try {
    const optOuts = await db
      .select()
      .from(optOutsTable)
      .orderBy(desc(optOutsTable.optedOutAt));

    const csvRows = [
      ['email', 'country', 'source', 'optedOutAt'].join(','),
      ...optOuts.map(o => [
        o.email,
        o.country || '',
        o.source || '',
        o.optedOutAt ? new Date(o.optedOutAt).toISOString() : '',
      ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    ];

    const csv = csvRows.join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=optouts_${new Date().toISOString().split('T')[0]}.csv`);
    res.send(csv);
  } catch (error: any) {
    console.error('Error exporting opt-outs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await db.delete(optOutsTable).where(eq(optOutsTable.id, id));
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting opt-out:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// CSV Import Job - accepts multiple files with base64 content
router.post('/import-csv-job', async (req: Request, res: Response) => {
  try {
    const { files, source } = req.body;

    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ success: false, error: 'No files provided' });
    }

    // Create the import job
    const jobId = nanoid();
    const [job] = await db
      .insert(systemJobsTable)
      .values({
        id: jobId,
        jobType: 'optout_csv_import',
        status: 'pending',
        progress: 0,
        logs: [],
        result: {
          files,
          source: source || 'csv_import',
          totalFiles: files.length,
          processedFiles: 0,
          totalEmails: 0,
          importedEmails: 0,
          skippedEmails: 0,
          duplicateEmails: 0,
        },
      })
      .returning();

    // Start processing in background
    processOptoutCsvImportJob(jobId).catch(error => {
      console.error('Error in opt-out CSV import job:', error);
    });

    res.json({ success: true, jobId });
  } catch (error: any) {
    console.error('Error starting opt-out CSV import job:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get import job status
router.get('/import-job/:jobId', async (req: Request, res: Response) => {
  try {
    const { jobId } = req.params;
    const [job] = await db
      .select()
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, jobId));

    if (!job) {
      return res.status(404).json({ success: false, error: 'Job not found' });
    }

    const logs = (job.logs as any[]) || [];
    const result = job.result as any;

    res.json({
      success: true,
      job: {
        id: job.id,
        status: job.status,
        progress: job.progress,
        logs: logs.slice(-20),
        result: result,
        error: job.error,
        checkpoint: result, // checkpoint data is stored in result
        createdAt: job.createdAt,
        completedAt: job.completedAt,
      }
    });
  } catch (error: any) {
    console.error('Error fetching import job:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Detect CSV delimiter (comma, semicolon, or tab)
function detectDelimiter(headerLine: string): string {
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const semicolonCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;

  if (tabCount > semicolonCount && tabCount > commaCount) return '\t';
  if (semicolonCount > commaCount) return ';';
  return ',';
}

// Remove BOM and clean header
function cleanHeader(header: string): string {
  let cleaned = header.replace(/^\uFEFF/, '');
  cleaned = cleaned.replace(/^\uFFFE/, '');
  cleaned = cleaned.replace(/^\uFEFF/, '');
  cleaned = cleaned.replace(/^[\x00-\x1F]+/, '');
  return cleaned;
}

// Background job processor for CSV import
async function processOptoutCsvImportJob(jobId: string) {
  const [job] = await db.select().from(systemJobsTable).where(eq(systemJobsTable.id, jobId));
  if (!job) return;

  try {
    const currentResult = (job.result as any) || {};
    const currentLogs = ((job.logs as any[]) || []).slice();

    currentLogs.push({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: `Starting opt-out CSV import with ${currentResult.totalFiles || 0} file(s)`,
    });

    await db.update(systemJobsTable)
      .set({
        status: 'processing',
        startedAt: new Date(),
        logs: currentLogs,
      })
      .where(eq(systemJobsTable.id, jobId));

    const files = currentResult.files || [];
    const source = currentResult.source || 'csv_import';
    let totalEmails = 0;
    let importedEmails = 0;
    let skippedEmails = 0;
    let duplicateEmails = 0;
    let processedFiles = 0;

    for (const file of files) {
      try {
        currentLogs.push({
          timestamp: new Date().toISOString(),
          level: 'info',
          message: `Processing file: ${file.name}`,
        });
        await db.update(systemJobsTable)
          .set({ logs: currentLogs })
          .where(eq(systemJobsTable.id, jobId));

        // Decode base64 content
        let csvContent = Buffer.from(file.content, 'base64').toString('utf-8');
        csvContent = cleanHeader(csvContent);

        const lines = csvContent.split(/\r?\n/).filter((line: string) => line.trim());

        if (lines.length === 0) {
          currentLogs.push({
            timestamp: new Date().toISOString(),
            level: 'warning',
            message: `File ${file.name} is empty`,
          });
          processedFiles++;
          continue;
        }

        const delimiter = detectDelimiter(lines[0]);
        const headerLine = cleanHeader(lines[0]);
        const header = headerLine.split(delimiter).map((h: string) =>
          h.trim().replace(/^["']|["']$/g, '').toLowerCase()
        );

        console.log(`File ${file.name}: Detected delimiter "${delimiter === '\t' ? 'TAB' : delimiter}", columns: ${header.slice(0, 5).join(', ')}...`);

        let emailIndex = header.findIndex((h: string) => h === 'email');
        if (emailIndex === -1) {
          emailIndex = header.findIndex((h: string) => h.includes('email'));
        }

        if (emailIndex === -1) {
          currentLogs.push({
            timestamp: new Date().toISOString(),
            level: 'warning',
            message: `File ${file.name}: No "Email" column found. Detected columns: ${header.slice(0, 5).join(', ')}...`,
          });
          processedFiles++;
          continue;
        }

        currentLogs.push({
          timestamp: new Date().toISOString(),
          level: 'info',
          message: `Found Email column at index ${emailIndex} (delimiter: ${delimiter === '\t' ? 'TAB' : delimiter})`,
        });
        await db.update(systemJobsTable)
          .set({ logs: currentLogs })
          .where(eq(systemJobsTable.id, jobId));

        const dataRows = lines.slice(1);
        totalEmails += dataRows.length;

        for (const row of dataRows) {
          const values = parseCSVRow(row, delimiter);
          const email = (values[emailIndex] || '').toLowerCase().trim();

          if (!email || !email.includes('@')) {
            skippedEmails++;
            continue;
          }

          try {
            const result = await db
              .insert(optOutsTable)
              .values({
                id: nanoid(),
                email,
                emailLower: email,
                country: '',
                source,
                optedOutAt: new Date(),
              })
              .onConflictDoNothing({ target: optOutsTable.emailLower })
              .returning();

            if (result.length > 0) {
              importedEmails++;
            } else {
              duplicateEmails++;
            }
          } catch (err: any) {
            if (err.code === '23505') {
              duplicateEmails++;
            } else {
              skippedEmails++;
            }
          }
        }

        processedFiles++;
        const progress = Math.round((processedFiles / files.length) * 100);

        currentLogs.push({
          timestamp: new Date().toISOString(),
          level: 'success',
          message: `Completed file ${file.name}: ${dataRows.length} rows processed`,
        });

        await db.update(systemJobsTable)
          .set({
            progress,
            logs: currentLogs,
            result: {
              ...currentResult,
              processedFiles,
              totalEmails,
              importedEmails,
              skippedEmails,
              duplicateEmails,
            },
          })
          .where(eq(systemJobsTable.id, jobId));

      } catch (fileError: any) {
        currentLogs.push({
          timestamp: new Date().toISOString(),
          level: 'error',
          message: `Error processing file ${file.name}: ${fileError.message}`,
        });
        processedFiles++;
        await db.update(systemJobsTable)
          .set({ logs: currentLogs })
          .where(eq(systemJobsTable.id, jobId));
      }
    }

    // Complete the job
    currentLogs.push({
      timestamp: new Date().toISOString(),
      level: 'success',
      message: `Import complete: ${importedEmails} new, ${duplicateEmails} duplicates, ${skippedEmails} skipped`,
    });

    await db.update(systemJobsTable)
      .set({
        status: 'completed',
        progress: 100,
        completedAt: new Date(),
        logs: currentLogs,
        result: {
          totalFiles: files.length,
          processedFiles,
          totalEmails,
          importedEmails,
          skippedEmails,
          duplicateEmails,
        },
      })
      .where(eq(systemJobsTable.id, jobId));

  } catch (error: any) {
    const currentLogs = ((job.logs as any[]) || []).slice();
    currentLogs.push({
      timestamp: new Date().toISOString(),
      level: 'error',
      message: `Job failed: ${error.message}`,
    });

    await db.update(systemJobsTable)
      .set({
        status: 'failed',
        error: error.message,
        logs: currentLogs,
      })
      .where(eq(systemJobsTable.id, jobId));
  }
}

// Helper to parse CSV row handling quoted values with custom delimiter
function parseCSVRow(row: string, delimiter: string = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < row.length; i++) {
    const char = row[i];

    if (char === '"' && (i === 0 || row[i-1] !== '\\')) {
      inQuotes = !inQuotes;
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim().replace(/^["']|["']$/g, ''));
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim().replace(/^["']|["']$/g, ''));
  return result;
}

export default router;
