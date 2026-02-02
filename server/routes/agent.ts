import { Router, Request, Response } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import mongoose from 'mongoose';
import { buildSystemPrompt, getQuickActions, normalizePageKey } from '../services/agent-context-service';

const router = Router();

// Lazy initialization of Anthropic client
let anthropicClient: Anthropic | null = null;

function getAnthropicClient(): Anthropic {
  if (!anthropicClient) {
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
    // Only use baseURL if explicitly set, not empty, and not localhost
    const rawBaseURL = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL?.trim();

    // Ignore localhost URLs (local proxies that may not be running)
    const isLocalhost = rawBaseURL && (rawBaseURL.includes('localhost') || rawBaseURL.includes('127.0.0.1'));
    const baseURL = isLocalhost ? undefined : rawBaseURL;

    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY environment variable is not set');
    }

    console.log('Initializing Anthropic client:');
    console.log('  - API Key:', apiKey.substring(0, 15) + '...');
    console.log('  - Base URL:', baseURL || '(default: https://api.anthropic.com)');
    if (isLocalhost) {
      console.log('  - Note: Ignoring localhost baseURL:', rawBaseURL);
    }

    const clientConfig: { apiKey: string; baseURL?: string; timeout?: number } = {
      apiKey,
      timeout: 60000, // 60 second timeout
    };

    // Only set baseURL if it's a valid non-localhost URL
    if (baseURL && baseURL.startsWith('http')) {
      clientConfig.baseURL = baseURL;
    }

    anthropicClient = new Anthropic(clientConfig);
  }
  return anthropicClient;
}

// Reset client (useful if config changes)
function resetAnthropicClient(): void {
  anthropicClient = null;
}

// MongoDB schema for agent conversations
const agentConversationSchema = new mongoose.Schema({
  title: { type: String, default: 'New Chat' },
  pageContext: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const agentMessageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'AgentConversation', required: true },
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

// Create indexes
agentMessageSchema.index({ conversationId: 1, createdAt: 1 });

const AgentConversation = mongoose.models.AgentConversation || mongoose.model('AgentConversation', agentConversationSchema);
const AgentMessage = mongoose.models.AgentMessage || mongoose.model('AgentMessage', agentMessageSchema);

/**
 * Get agent configuration status (for debugging)
 */
router.get('/status', async (req: Request, res: Response) => {
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
  const rawBaseURL = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL?.trim();
  const isLocalhost = rawBaseURL && (rawBaseURL.includes('localhost') || rawBaseURL.includes('127.0.0.1'));

  // Reset client to pick up any config changes
  resetAnthropicClient();

  res.json({
    success: true,
    data: {
      configured: !!apiKey,
      apiKeyPrefix: apiKey ? apiKey.substring(0, 15) + '...' : null,
      rawBaseURL: rawBaseURL || null,
      effectiveBaseURL: isLocalhost ? 'https://api.anthropic.com (localhost ignored)' : (rawBaseURL || 'https://api.anthropic.com (default)'),
      localhostIgnored: isLocalhost,
      envVarsChecked: ['ANTHROPIC_API_KEY', 'AI_INTEGRATIONS_ANTHROPIC_API_KEY'],
    }
  });
});

/**
 * Get all conversations
 */
router.get('/conversations', async (req: Request, res: Response) => {
  try {
    const conversations = await AgentConversation.find()
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, data: conversations });
  } catch (error) {
    console.error('Error fetching conversations:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch conversations' });
  }
});

/**
 * Get a single conversation with messages
 */
router.get('/conversations/:id', async (req: Request, res: Response) => {
  try {
    const conversation = await AgentConversation.findById(req.params.id).lean();
    if (!conversation) {
      return res.status(404).json({ success: false, error: 'Conversation not found' });
    }

    const messages = await AgentMessage.find({ conversationId: req.params.id })
      .sort({ createdAt: 1 })
      .lean();

    res.json({ success: true, data: { ...conversation, messages } });
  } catch (error) {
    console.error('Error fetching conversation:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch conversation' });
  }
});

/**
 * Create a new conversation
 */
router.post('/conversations', async (req: Request, res: Response) => {
  try {
    const { title, pageContext } = req.body;
    const conversation = await AgentConversation.create({
      title: title || 'New Chat',
      pageContext
    });
    res.status(201).json({ success: true, data: conversation });
  } catch (error) {
    console.error('Error creating conversation:', error);
    res.status(500).json({ success: false, error: 'Failed to create conversation' });
  }
});

/**
 * Delete a conversation
 */
router.delete('/conversations/:id', async (req: Request, res: Response) => {
  try {
    await AgentMessage.deleteMany({ conversationId: req.params.id });
    await AgentConversation.findByIdAndDelete(req.params.id);
    res.status(204).send();
  } catch (error) {
    console.error('Error deleting conversation:', error);
    res.status(500).json({ success: false, error: 'Failed to delete conversation' });
  }
});

/**
 * Get quick actions for a page
 */
router.get('/quick-actions', async (req: Request, res: Response) => {
  try {
    const page = req.query.page as string || 'dashboard';
    const pageKey = normalizePageKey(page);
    const quickActions = getQuickActions(pageKey);
    res.json({ success: true, data: quickActions });
  } catch (error) {
    console.error('Error fetching quick actions:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch quick actions' });
  }
});

/**
 * Send a message and get AI response (streaming)
 */
router.post('/chat', async (req: Request, res: Response) => {
  try {
    const { conversationId, message, pageContext, additionalContext } = req.body;

    if (!message) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }

    // Check if API key is configured
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'AI service not configured. Please set ANTHROPIC_API_KEY environment variable.'
      });
    }

    let conversation;
    let convoId = conversationId;

    // Create or get conversation
    if (conversationId) {
      conversation = await AgentConversation.findById(conversationId);
      if (!conversation) {
        return res.status(404).json({ success: false, error: 'Conversation not found' });
      }
    } else {
      // Create new conversation
      const title = message.length > 50 ? message.substring(0, 50) + '...' : message;
      conversation = await AgentConversation.create({
        title,
        pageContext: pageContext || 'dashboard'
      });
      convoId = conversation._id;
    }

    // Save user message
    await AgentMessage.create({
      conversationId: convoId,
      role: 'user',
      content: message
    });

    // Get conversation history
    const previousMessages = await AgentMessage.find({ conversationId: convoId })
      .sort({ createdAt: 1 })
      .lean();

    // Build messages array for Anthropic
    const chatMessages = previousMessages.map(m => ({
      role: m.role as 'user' | 'assistant',
      content: m.content
    }));

    // Build system prompt with page context
    const pageKey = normalizePageKey(pageContext || 'dashboard');
    const systemPrompt = buildSystemPrompt(pageKey, additionalContext);

    // Set up SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Conversation-Id', convoId.toString());

    // Stream response from Anthropic
    const stream = getAnthropicClient().messages.stream({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      system: systemPrompt,
      messages: chatMessages
    });

    let fullResponse = '';

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        const content = event.delta.text;
        if (content) {
          fullResponse += content;
          res.write(`data: ${JSON.stringify({ content, conversationId: convoId.toString() })}\n\n`);
        }
      }
    }

    // Save assistant message
    await AgentMessage.create({
      conversationId: convoId,
      role: 'assistant',
      content: fullResponse
    });

    // Update conversation timestamp
    await AgentConversation.findByIdAndUpdate(convoId, { updatedAt: new Date() });

    res.write(`data: ${JSON.stringify({ done: true, conversationId: convoId.toString() })}\n\n`);
    res.end();

  } catch (error: any) {
    console.error('Error in chat:', error);

    // Determine error type and message
    let errorMessage = error.message || 'Failed to process message';
    let statusCode = 500;

    // Handle specific error types
    if (error.status === 401 || errorMessage.includes('authentication') || errorMessage.includes('invalid x-api-key')) {
      errorMessage = 'Invalid API key. Please check your ANTHROPIC_API_KEY environment variable.';
      statusCode = 401;
      // Reset client so it can be reinitialized with new key
      resetAnthropicClient();
    } else if (error.status === 429) {
      errorMessage = 'Rate limit exceeded. Please try again later.';
      statusCode = 429;
    } else if (errorMessage.includes('Connection error') || errorMessage.includes('ECONNREFUSED') || errorMessage.includes('ETIMEDOUT') || errorMessage.includes('network')) {
      errorMessage = 'Unable to connect to AI service. Please check your network connection and try again.';
      statusCode = 503;
      // Reset client in case baseURL was wrong
      resetAnthropicClient();
    } else if (error.code === 'ENOTFOUND') {
      errorMessage = 'AI service host not found. Please check your network connection.';
      statusCode = 503;
      resetAnthropicClient();
    }

    // Check if headers already sent (SSE streaming started)
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: errorMessage })}\n\n`);
      res.end();
    } else {
      res.status(statusCode).json({
        success: false,
        error: errorMessage
      });
    }
  }
});

/**
 * Non-streaming chat endpoint for simple responses
 */
router.post('/chat/simple', async (req: Request, res: Response) => {
  try {
    const { message, pageContext, additionalContext } = req.body;

    if (!message) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }

    // Check if API key is configured
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'AI service not configured. Please set ANTHROPIC_API_KEY environment variable.'
      });
    }

    // Build system prompt
    const pageKey = normalizePageKey(pageContext || 'dashboard');
    const systemPrompt = buildSystemPrompt(pageKey, additionalContext);

    // Get response from Anthropic
    const response = await getAnthropicClient().messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      system: systemPrompt,
      messages: [{ role: 'user', content: message }]
    });

    const assistantMessage = response.content[0].type === 'text'
      ? response.content[0].text
      : '';

    res.json({
      success: true,
      data: {
        message: assistantMessage,
        usage: response.usage
      }
    });

  } catch (error: any) {
    console.error('Error in simple chat:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to process message'
    });
  }
});

export default router;
