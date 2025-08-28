import { Router } from 'express';
import { newsletterUserService } from '../services/newsletter-user-service';
import { insertNewsletterUserSchema } from '../../shared/schema';
import { nanoid } from 'nanoid';

const router = Router();

// Get newsletter users with filtering and pagination
router.get('/', async (req, res) => {
  try {
    const page = parseInt(req.query.page as string) || 0;
    const limit = parseInt(req.query.limit as string) || 20;
    const status = req.query.status as string || 'all';
    const searchTerm = req.query.search as string || '';
    const tags = req.query.tags ? (req.query.tags as string).split(',') : [];

    const result = await newsletterUserService.getNewsletterUsers(page, limit, status, searchTerm, tags);
    
    res.json({
      success: true,
      data: result.data,
      pagination: result.pagination
    });
  } catch (error) {
    console.error('Error fetching newsletter users:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch newsletter users'
    });
  }
});

// Get newsletter user by ID
router.get('/:id', async (req, res) => {
  try {
    const user = await newsletterUserService.getNewsletterUserById(req.params.id);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'Newsletter user not found'
      });
    }
    
    res.json({
      success: true,
      data: user
    });
  } catch (error) {
    console.error('Error fetching newsletter user:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch newsletter user'
    });
  }
});

// Create newsletter user
router.post('/', async (req, res) => {
  try {
    const validation = insertNewsletterUserSchema.safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid data',
        details: validation.error.errors
      });
    }

    const user = await newsletterUserService.createNewsletterUser(validation.data);
    
    res.status(201).json({
      success: true,
      data: user
    });
  } catch (error) {
    console.error('Error creating newsletter user:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create newsletter user'
    });
  }
});

// Update newsletter user
router.put('/:id', async (req, res) => {
  try {
    const validation = insertNewsletterUserSchema.partial().safeParse(req.body);
    
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid data',
        details: validation.error.errors
      });
    }

    const user = await newsletterUserService.updateNewsletterUser(req.params.id, validation.data);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'Newsletter user not found'
      });
    }
    
    res.json({
      success: true,
      data: user
    });
  } catch (error) {
    console.error('Error updating newsletter user:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to update newsletter user'
    });
  }
});

// Delete newsletter user
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await newsletterUserService.deleteNewsletterUser(req.params.id);
    
    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Newsletter user not found'
      });
    }
    
    res.json({
      success: true,
      message: 'Newsletter user deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting newsletter user:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to delete newsletter user'
    });
  }
});

// Bulk import newsletter users
router.post('/bulk-import', async (req, res) => {
  try {
    const { users } = req.body;
    
    if (!Array.isArray(users)) {
      return res.status(400).json({
        success: false,
        error: 'Users must be an array'
      });
    }

    const results = await newsletterUserService.bulkImport(users);
    
    res.json({
      success: true,
      data: results
    });
  } catch (error) {
    console.error('Error bulk importing newsletter users:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to bulk import newsletter users'
    });
  }
});

// Unsubscribe user by email
router.post('/unsubscribe', async (req, res) => {
  try {
    const { email } = req.body;
    
    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'Email is required'
      });
    }

    const user = await newsletterUserService.unsubscribeUser(email);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'Newsletter user not found'
      });
    }
    
    res.json({
      success: true,
      data: user
    });
  } catch (error) {
    console.error('Error unsubscribing newsletter user:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to unsubscribe newsletter user'
    });
  }
});

// Add tags to users
router.post('/tags/add', async (req, res) => {
  try {
    const { userIds, tags } = req.body;
    
    if (!Array.isArray(userIds) || !Array.isArray(tags)) {
      return res.status(400).json({
        success: false,
        error: 'userIds and tags must be arrays'
      });
    }

    const count = await newsletterUserService.addTags(userIds, tags);
    
    res.json({
      success: true,
      data: { modifiedCount: count }
    });
  } catch (error) {
    console.error('Error adding tags:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to add tags'
    });
  }
});

// Remove tags from users
router.post('/tags/remove', async (req, res) => {
  try {
    const { userIds, tags } = req.body;
    
    if (!Array.isArray(userIds) || !Array.isArray(tags)) {
      return res.status(400).json({
        success: false,
        error: 'userIds and tags must be arrays'
      });
    }

    const count = await newsletterUserService.removeTags(userIds, tags);
    
    res.json({
      success: true,
      data: { modifiedCount: count }
    });
  } catch (error) {
    console.error('Error removing tags:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to remove tags'
    });
  }
});

// Get newsletter user stats
router.get('/stats/overview', async (req, res) => {
  try {
    const stats = await newsletterUserService.getStats();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    console.error('Error fetching newsletter user stats:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch newsletter user stats'
    });
  }
});

export default router;