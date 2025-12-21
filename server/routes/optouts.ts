import { Router, Request, Response } from 'express';
import { OptOut } from '../models/OptOut';
import { SystemJob } from '../models/SystemJob';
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

    const filter: any = {};
    if (search) {
      // Use emailLower for case-insensitive search - prefix match uses index efficiently
      const searchLower = search.toLowerCase().trim();
      filter.emailLower = { $regex: `^${searchLower}` };
    }
    if (country) {
      filter.country = country;
    }
    if (source) {
      filter.source = source;
    }

    const total = await OptOut.countDocuments(filter);
    const optOuts = await OptOut.find(filter)
      .sort({ optedOutAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const sources = await OptOut.distinct('source');
    const countries = await OptOut.distinct('country');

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
        countries: countries.filter(c => c),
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
    const optOut = new OptOut({
      email: parsed.email.toLowerCase().trim(),
      country: parsed.country,
      source: parsed.source,
      optedOutAt: parsed.optedOutAt ? new Date(parsed.optedOutAt) : new Date(),
    });

    await optOut.save();
    res.json({ success: true, data: optOut });
  } catch (error: any) {
    if (error.code === 11000) {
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

        await OptOut.updateOne(
          { email },
          {
            $setOnInsert: {
              email,
              country: record.country || '',
              source: record.source || 'import',
              optedOutAt: record.optedOutAt ? new Date(record.optedOutAt) : new Date(),
            }
          },
          { upsert: true }
        );
        imported++;
      } catch (err: any) {
        if (err.code !== 11000) {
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
    const optOuts = await OptOut.find({})
      .sort({ optedOutAt: -1 })
      .lean();

    const csvRows = [
      ['email', 'country', 'source', 'optedOutAt'].join(','),
      ...optOuts.map(o => [
        o.email,
        o.country || '',
        o.source,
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
    await OptOut.findByIdAndDelete(id);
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
    const job = new SystemJob({
      jobType: 'optout_csv_import',
      status: 'pending',
      triggeredBy: 'manual',
      progress: 0,
      logs: [],
      checkpoint: {
        files,
        source: source || 'csv_import',
        totalFiles: files.length,
        processedFiles: 0,
        totalEmails: 0,
        importedEmails: 0,
        skippedEmails: 0,
        duplicateEmails: 0,
      }
    });

    await job.save();
    const jobId = (job._id as any).toString();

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
    const job = await SystemJob.findById(jobId).lean();
    
    if (!job) {
      return res.status(404).json({ success: false, error: 'Job not found' });
    }

    res.json({
      success: true,
      job: {
        id: job._id,
        status: job.status,
        progress: job.progress,
        logs: job.logs.slice(-20), // Last 20 logs
        result: job.result,
        error: job.error,
        checkpoint: job.checkpoint,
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
  // Count occurrences of each potential delimiter
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const semicolonCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;

  // Return the delimiter with the most occurrences
  if (tabCount > semicolonCount && tabCount > commaCount) return '\t';
  if (semicolonCount > commaCount) return ';';
  return ',';
}

// Remove BOM and clean header
function cleanHeader(header: string): string {
  // Remove UTF-8 BOM (EF BB BF)
  let cleaned = header.replace(/^\uFEFF/, '');
  // Remove UTF-16 BOM
  cleaned = cleaned.replace(/^\uFFFE/, '');
  cleaned = cleaned.replace(/^\uFEFF/, '');
  // Remove any other invisible characters at the start
  cleaned = cleaned.replace(/^[\x00-\x1F]+/, '');
  return cleaned;
}

// Background job processor for CSV import
async function processOptoutCsvImportJob(jobId: string) {
  const job = await SystemJob.findById(jobId);
  if (!job) return;

  try {
    job.status = 'processing';
    job.startedAt = new Date();
    job.logs.push({
      timestamp: new Date(),
      level: 'info',
      message: `Starting opt-out CSV import with ${job.checkpoint?.totalFiles || 0} file(s)`,
    });
    await job.save();

    const files = job.checkpoint?.files || [];
    const source = job.checkpoint?.source || 'csv_import';
    let totalEmails = 0;
    let importedEmails = 0;
    let skippedEmails = 0;
    let duplicateEmails = 0;
    let processedFiles = 0;

    for (const file of files) {
      try {
        job.logs.push({
          timestamp: new Date(),
          level: 'info',
          message: `Processing file: ${file.name}`,
        });
        await job.save();

        // Decode base64 content
        let csvContent = Buffer.from(file.content, 'base64').toString('utf-8');
        
        // Clean BOM from start of file
        csvContent = cleanHeader(csvContent);
        
        const lines = csvContent.split(/\r?\n/).filter(line => line.trim());
        
        if (lines.length === 0) {
          job.logs.push({
            timestamp: new Date(),
            level: 'warning',
            message: `File ${file.name} is empty`,
          });
          processedFiles++;
          continue;
        }

        // Detect delimiter from first line
        const delimiter = detectDelimiter(lines[0]);
        
        // Parse header with detected delimiter
        const headerLine = cleanHeader(lines[0]);
        const header = headerLine.split(delimiter).map(h => 
          h.trim().replace(/^["']|["']$/g, '').toLowerCase()
        );
        
        // Log detected columns for debugging
        console.log(`File ${file.name}: Detected delimiter "${delimiter === '\t' ? 'TAB' : delimiter}", columns: ${header.slice(0, 5).join(', ')}...`);
        
        // Find Email column - check for exact match or contains 'email'
        let emailIndex = header.findIndex(h => h === 'email');
        if (emailIndex === -1) {
          emailIndex = header.findIndex(h => h.includes('email'));
        }

        if (emailIndex === -1) {
          job.logs.push({
            timestamp: new Date(),
            level: 'warning',
            message: `File ${file.name}: No "Email" column found. Detected columns: ${header.slice(0, 5).join(', ')}...`,
          });
          processedFiles++;
          continue;
        }
        
        job.logs.push({
          timestamp: new Date(),
          level: 'info',
          message: `Found Email column at index ${emailIndex} (delimiter: ${delimiter === '\t' ? 'TAB' : delimiter})`,
        });
        await job.save();

        // Process data rows
        const dataRows = lines.slice(1);
        totalEmails += dataRows.length;

        for (const row of dataRows) {
          // Parse CSV row (handle quoted values) with detected delimiter
          const values = parseCSVRow(row, delimiter);
          const email = (values[emailIndex] || '').toLowerCase().trim();

          if (!email || !email.includes('@')) {
            skippedEmails++;
            continue;
          }

          try {
            const result = await OptOut.updateOne(
              { email },
              {
                $setOnInsert: {
                  email,
                  country: '',
                  source,
                  optedOutAt: new Date(),
                }
              },
              { upsert: true }
            );

            if (result.upsertedCount > 0) {
              importedEmails++;
            } else {
              duplicateEmails++;
            }
          } catch (err: any) {
            if (err.code === 11000) {
              duplicateEmails++;
            } else {
              skippedEmails++;
            }
          }
        }

        processedFiles++;
        job.checkpoint = {
          ...job.checkpoint,
          processedFiles,
          totalEmails,
          importedEmails,
          skippedEmails,
          duplicateEmails,
        };
        job.progress = Math.round((processedFiles / files.length) * 100);

        job.logs.push({
          timestamp: new Date(),
          level: 'success',
          message: `Completed file ${file.name}: ${dataRows.length} rows processed`,
        });
        await job.save();

      } catch (fileError: any) {
        job.logs.push({
          timestamp: new Date(),
          level: 'error',
          message: `Error processing file ${file.name}: ${fileError.message}`,
        });
        processedFiles++;
        await job.save();
      }
    }

    // Complete the job
    job.status = 'completed';
    job.progress = 100;
    job.completedAt = new Date();
    job.result = {
      totalFiles: files.length,
      processedFiles,
      totalEmails,
      importedEmails,
      skippedEmails,
      duplicateEmails,
    };
    job.logs.push({
      timestamp: new Date(),
      level: 'success',
      message: `Import complete: ${importedEmails} new, ${duplicateEmails} duplicates, ${skippedEmails} skipped`,
    });
    await job.save();

  } catch (error: any) {
    job.status = 'failed';
    job.error = error.message;
    job.logs.push({
      timestamp: new Date(),
      level: 'error',
      message: `Job failed: ${error.message}`,
    });
    await job.save();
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
