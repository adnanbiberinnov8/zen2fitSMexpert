import { Router, Request, Response } from 'express';
import { TestEmailChunk } from '../models/TestEmailChunk.js';
import { nanoid } from 'nanoid';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const chunks = await TestEmailChunk.find()
      .sort({ lastUsedAt: -1 })
      .limit(20)
      .lean();
    
    res.json({ success: true, data: chunks });
  } catch (error: any) {
    console.error('Error fetching test email chunks:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const { emails, label } = req.body;
    
    if (!emails || !Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ success: false, error: 'Emails array is required' });
    }
    
    const normalizedEmails = emails
      .map((e: string) => e.trim().toLowerCase())
      .filter((e: string) => e.length > 0);
    
    if (normalizedEmails.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one valid email is required' });
    }
    
    const emailsKey = normalizedEmails.slice().sort().join(',');
    
    const allChunks = await TestEmailChunk.find().lean();
    const existingChunk = allChunks.find(chunk => {
      const chunkKey = chunk.emails.slice().sort().join(',');
      return chunkKey === emailsKey;
    });
    
    if (existingChunk) {
      const updateData: any = { lastUsedAt: new Date() };
      if (label) updateData.label = label;
      const updated = await TestEmailChunk.findByIdAndUpdate(
        existingChunk._id,
        updateData,
        { new: true }
      );
      return res.json({ success: true, data: updated, isExisting: true });
    }
    
    const chunk = new TestEmailChunk({
      _id: nanoid(),
      emails: normalizedEmails,
      label: label || undefined,
      lastUsedAt: new Date(),
    });
    
    await chunk.save();
    res.json({ success: true, data: chunk, isExisting: false });
  } catch (error: any) {
    console.error('Error creating test email chunk:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.patch('/:id/use', async (req: Request, res: Response) => {
  try {
    const chunk = await TestEmailChunk.findByIdAndUpdate(
      req.params.id,
      { lastUsedAt: new Date() },
      { new: true }
    );
    
    if (!chunk) {
      return res.status(404).json({ success: false, error: 'Chunk not found' });
    }
    
    res.json({ success: true, data: chunk });
  } catch (error: any) {
    console.error('Error updating test email chunk:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const result = await TestEmailChunk.findByIdAndDelete(req.params.id);
    
    if (!result) {
      return res.status(404).json({ success: false, error: 'Chunk not found' });
    }
    
    res.json({ success: true, message: 'Chunk deleted' });
  } catch (error: any) {
    console.error('Error deleting test email chunk:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
