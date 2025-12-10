import { Router, Request, Response } from 'express';
import { OptOut } from '../models/OptOut';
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
      filter.email = { $regex: search, $options: 'i' };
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

export default router;
