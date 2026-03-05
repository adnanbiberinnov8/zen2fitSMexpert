/**
 * Global AI Assistant
 *
 * A modern floating chat widget that appears on all pages.
 * Supports all feature agents and maintains conversation history.
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import {
  Bot,
  X,
  Send,
  Sparkles,
  ChevronDown,
  Loader2,
  Check,
  XCircle,
  ExternalLink,
  Trash2,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

// Types
interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  feature?: string;
  result?: {
    success: boolean;
    message: string;
    data?: any;
    actions?: Array<{
      label: string;
      type: string;
      url?: string;
    }>;
  };
  jobId?: string;
  pendingAction?: {
    skillName: string;
    params: any;
    preview: any;
  };
}

// Feature detection based on user intent
// Creative director keywords checked FIRST (highest priority)
const CREATIVE_DIRECTOR_KEYWORDS = [
  'build me an email', 'create an email', 'make an email', 'design an email', 'write an email',
  'email for', 'email about', 'email promoting', 'email to promote',
  'email that leads to', 'email campaign for', 'promotional email',
  'build email', 'create email', 'make email',
  'brief:', 'brief for', 'creative brief',
  'create an email template', 'build an email template',
  'email template for',
];

// Patterns that indicate content creation intent (creative director)
const CREATION_PATTERNS = [
  /(?:create|build|make|design|write)\b.*\bemail\b/i,
  /\bemail\b.*\b(?:for|about|promoting|to promote)\b/i,
  /\bemail\b.*\bleads?\s+to\b/i,
  /\bemail\s+template\s+for\b/i,
];

const SOCIAL_MEDIA_KEYWORDS = [
  'instagram', 'tiktok', 'social media', 'social post', 'reel', 'story for instagram',
  'story for tiktok', 'carousel', 'linkedin post', 'facebook post',
  'create a post', 'generate a post', 'content calendar',
  'social content', 'hashtag',
];

const SOCIAL_MEDIA_PATTERNS = [
  /(?:create|generate|make)\b.*\b(?:post|reel|story|carousel|video)\b.*\b(?:for|on|about)\b/i,
  /\b(?:instagram|tiktok|linkedin|facebook)\b.*\b(?:post|content|story|reel|carousel)\b/i,
];

const FEATURE_KEYWORDS: Record<string, string[]> = {
  'social-media': SOCIAL_MEDIA_KEYWORDS,
  segments: [
    'segment', 'users who', 'customers who', 'people who', 'filter users', 'create segment', 'target',
    'how many segment', 'segment stats', 'folder', 'platform stats', 'overview', 'total users',
    'how many users', 'analytics', 'statistics', 'which segment',
    'order', 'orders', 'revenue', 'sales', 'sold', 'purchased',
    'cart', 'carts', 'basket', 'baskets', 'abandoned', 'conversion'
  ],
  workflows: ['workflow', 'automation', 'drip', 'sequence', 'welcome series', 'email flow', 'nurture', 'how many workflow', 'active workflow'],
  campaigns: ['campaign', 'send email', 'newsletter', 'blast', 'broadcast', 'mail to', 'how many campaign', 'email performance', 'open rate', 'delivery'],
  'email-builder': ['list templates', 'show templates', 'email design', 'module library', 'email styles'],
};

function detectFeatures(message: string): string[] {
  const lowerMessage = message.toLowerCase();
  const detected: string[] = [];

  // Check creative director - any intent to create/build email content
  let isCreativeDirector = false;
  for (const keyword of CREATIVE_DIRECTOR_KEYWORDS) {
    if (lowerMessage.includes(keyword)) { isCreativeDirector = true; break; }
  }
  if (!isCreativeDirector) {
    for (const pattern of CREATION_PATTERNS) {
      if (pattern.test(message)) { isCreativeDirector = true; break; }
    }
  }
  if (isCreativeDirector) detected.push('creative-director');

  // Check social media patterns
  let isSocialMedia = false;
  for (const keyword of SOCIAL_MEDIA_KEYWORDS) {
    if (lowerMessage.includes(keyword)) { isSocialMedia = true; break; }
  }
  if (!isSocialMedia) {
    for (const pattern of SOCIAL_MEDIA_PATTERNS) {
      if (pattern.test(message)) { isSocialMedia = true; break; }
    }
  }
  if (isSocialMedia) detected.push('social-media');

  // If we already found features, return them
  if (detected.length > 0) return detected;

  // Then check other features
  for (const [feature, keywords] of Object.entries(FEATURE_KEYWORDS)) {
    for (const keyword of keywords) {
      if (lowerMessage.includes(keyword)) {
        return [feature];
      }
    }
  }

  return ['segments'];
}

// Back-compat wrapper for single-feature contexts
function detectFeature(message: string): string {
  return detectFeatures(message)[0];
}

// Get navigation URL from result data
function getNavigationUrl(feature: string, result: any): string | null {
  if (!result?.data) return null;

  const data = result.data;

  switch (feature) {
    case 'segments':
      if (data.id || data.segmentId) {
        return `/segments?id=${data.id || data.segmentId}`;
      }
      break;
    case 'workflows':
      if (data.workflowId || data.id) {
        return `/workflows/${data.workflowId || data.id}/edit`;
      }
      break;
    case 'campaigns':
      if (data.campaignId || data.id) {
        return `/campaigns/${data.campaignId || data.id}`;
      }
      break;
    case 'email-builder':
    case 'creative-director':
      if (data.templateId || data.id) {
        return `/email-builder/${data.templateId || data.id}`;
      }
      break;
    case 'social-media':
      return '/social-media';
  }

  return null;
}

// Local storage keys
const STORAGE_KEY = 'cdp_ai_conversation';
const OPEN_STATE_KEY = 'cdp_ai_open';

function loadConversation(): Message[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.map((m: any) => ({
        ...m,
        timestamp: new Date(m.timestamp)
      }));
    }
  } catch (e) {
    console.error('Failed to load conversation:', e);
  }
  return [];
}

function saveConversation(messages: Message[]) {
  try {
    // Keep last 50 messages
    const toSave = messages.slice(-50);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch (e) {
    console.error('Failed to save conversation:', e);
  }
}

function loadOpenState(): boolean {
  try {
    return localStorage.getItem(OPEN_STATE_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveOpenState(isOpen: boolean) {
  try {
    localStorage.setItem(OPEN_STATE_KEY, isOpen ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function GlobalAIAssistant() {
  const [isOpen, setIsOpen] = useState(() => loadOpenState());
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<Message[]>(() => loadConversation());
  const [input, setInput] = useState('');
  const [pendingAction, setPendingAction] = useState<Message['pendingAction'] | null>(null);
  const [currentFeature, setCurrentFeature] = useState<string>('segments');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { toast } = useToast();
  const [, navigate] = useLocation();

  // Save conversation when messages change
  useEffect(() => {
    if (messages.length > 0) {
      saveConversation(messages);
    }
  }, [messages]);

  // Save open state when it changes
  useEffect(() => {
    saveOpenState(isOpen);
  }, [isOpen]);

  // Scroll to bottom when messages change or chat opens
  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      // ScrollArea uses a viewport inside, we need to find it
      const viewport = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]');
      if (viewport) {
        viewport.scrollTop = viewport.scrollHeight;
      }
    }
  }, []);

  useEffect(() => {
    // Small delay to ensure content is rendered
    const timer = setTimeout(scrollToBottom, 50);
    return () => clearTimeout(timer);
  }, [messages, isOpen, scrollToBottom]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Chat mutation
  const chatMutation = useMutation({
    mutationFn: async ({ message, feature, context }: { message: string; feature: string; context?: Record<string, any> }) => {
      const conversationHistory = messages.slice(-10).map(m => ({
        role: m.role,
        content: m.content
      }));

      const response = await fetch(`/api/feature-agents/${feature}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message,
          conversationHistory,
          context: context || { source: 'global-assistant' }
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to send message');
      }

      return { ...(await response.json()), feature };
    },
    onSuccess: (data) => {
      const response = data.data;
      const feature = data.feature;

      const assistantMessage: Message = {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: response.message,
        timestamp: new Date(),
        feature,
        result: response.result,
        jobId: response.jobId,
        pendingAction: response.pendingAction
      };

      setMessages(prev => [...prev, assistantMessage]);

      // Scroll to bottom after message is added
      setTimeout(scrollToBottom, 100);

      if (response.pendingAction) {
        setPendingAction(response.pendingAction);
      }

      // Invalidate jobs list when a new job is created
      if (response.jobId) {
        queryClient.invalidateQueries({ queryKey: ['/api/system-jobs'] });
      }

      // Auto-navigate if action completed successfully
      if (response.result?.success && !response.pendingAction) {
        const navUrl = getNavigationUrl(feature, response.result);
        if (navUrl) {
          // Invalidate relevant queries
          queryClient.invalidateQueries({ queryKey: [`/api/${feature}`] });

          // Show navigation option
          toast({
            title: 'Action completed',
            description: 'Click to view the created item',
            action: (
              <Button size="sm" variant="outline" onClick={() => navigate(navUrl)}>
                View <ExternalLink className="ml-1 h-3 w-3" />
              </Button>
            )
          });
        }
      }
    },
    onError: (error: Error) => {
      setMessages(prev => [...prev, {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: `Sorry, I encountered an error: ${error.message}`,
        timestamp: new Date()
      }]);
      setTimeout(scrollToBottom, 100);
    }
  });

  // Confirm action mutation
  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!pendingAction) throw new Error('No pending action');

      const response = await fetch(`/api/feature-agents/${currentFeature}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          skillName: pendingAction.skillName,
          params: pendingAction.params
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to confirm action');
      }

      return response.json();
    },
    onSuccess: (data) => {
      const result = data.data;

      setMessages(prev => [...prev, {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: result.success ? `Done! ${result.message}` : `Failed: ${result.message}`,
        timestamp: new Date(),
        feature: currentFeature,
        result
      }]);

      setPendingAction(null);
      setTimeout(scrollToBottom, 100);

      // Navigate to created item
      if (result.success) {
        const navUrl = getNavigationUrl(currentFeature, result);
        if (navUrl) {
          queryClient.invalidateQueries({ queryKey: [`/api/${currentFeature}`] });
          queryClient.invalidateQueries({ queryKey: ['/api/segments'] });

          setTimeout(() => {
            navigate(navUrl);
            setIsOpen(false);
          }, 500);
        }
      }
    },
    onError: (error: Error) => {
      toast({
        title: 'Action failed',
        description: error.message,
        variant: 'destructive'
      });
      setTimeout(scrollToBottom, 100);
    }
  });

  const handleSend = useCallback(() => {
    const trimmedInput = input.trim();
    if (!trimmedInput || chatMutation.isPending) return;

    const features = detectFeatures(trimmedInput);
    setCurrentFeature(features[0]);

    // Add user message
    setMessages(prev => [...prev, {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: trimmedInput,
      timestamp: new Date()
    }]);

    setInput('');

    // Scroll to bottom after user message
    setTimeout(scrollToBottom, 50);

    if (features.length > 1) {
      // Multi-feature request: fire sequentially, passing first result as context to second
      const runSequential = async () => {
        let previousResult: any = null;
        for (const feature of features) {
          setCurrentFeature(feature);
          const context: Record<string, any> = { source: 'global-assistant' };
          if (previousResult) {
            context.campaignContext = {
              contentPlan: previousResult.result?.data?.contentPlan,
              heroImageUrl: previousResult.result?.data?.heroImageUrl,
              sourceFeature: 'creative-director',
              brief: trimmedInput,
            };
          }
          const res = await chatMutation.mutateAsync({ message: trimmedInput, feature, context });
          previousResult = res?.data;
        }
      };
      runSequential();
    } else {
      chatMutation.mutate({ message: trimmedInput, feature: features[0] });
    }
  }, [input, chatMutation, scrollToBottom]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClearHistory = () => {
    setMessages([]);
    setPendingAction(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  const handleCancel = () => {
    setPendingAction(null);
    setMessages(prev => [...prev, {
      id: `msg-${Date.now()}`,
      role: 'assistant',
      content: 'Action cancelled. What else can I help you with?',
      timestamp: new Date()
    }]);
    setTimeout(scrollToBottom, 100);
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full bg-gradient-to-br from-[#1E3A5F] to-[#2A4A70] text-white shadow-lg hover:shadow-xl transition-all hover:scale-105 flex items-center justify-center group"
      >
        <Bot className="h-6 w-6" />
        <span className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full border-2 border-white" />
        <span className="absolute bottom-full right-0 mb-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
          AI Assistant
        </span>
      </button>
    );
  }

  return (
    <div
      className={cn(
        "fixed z-50 bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 flex flex-col transition-all duration-300",
        isExpanded
          ? "bottom-4 right-4 left-4 top-20 md:left-auto md:w-[600px] md:top-4"
          : "bottom-6 right-6 w-[400px] h-[600px]"
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800 bg-gradient-to-r from-[#1E3A5F] to-[#2A4A70] text-white rounded-t-2xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-semibold flex items-center gap-2">
              CDP Assistant
              <Sparkles className="h-3 w-3 text-yellow-300" />
            </h3>
            <p className="text-xs text-white/70">Segments, Workflows, Campaigns & more</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10"
            onClick={handleClearHistory}
            title="Clear history"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10"
            onClick={() => setIsOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 p-4" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#1E3A5F]/10 to-[#2A4A70]/10 flex items-center justify-center mb-4">
              <Sparkles className="h-8 w-8 text-[#1E3A5F]" />
            </div>
            <h4 className="font-semibold text-gray-900 dark:text-gray-100 mb-2">How can I help you?</h4>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
              I can answer questions, show analytics, and create segments, workflows, campaigns & templates.
            </p>
            <div className="grid grid-cols-1 gap-2 w-full max-w-xs">
              {[
                'How many orders this week?',
                'Show me abandoned carts',
                'How many segments do I have?',
                'Create a segment for VIP customers'
              ].map((suggestion, i) => (
                <button
                  key={i}
                  onClick={() => setInput(suggestion)}
                  className="text-left px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-sm text-gray-700 dark:text-gray-300 transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  "flex gap-3",
                  message.role === 'user' ? "flex-row-reverse" : ""
                )}
              >
                <div className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0",
                  message.role === 'user'
                    ? "bg-[#1E3A5F] text-white"
                    : "bg-gradient-to-br from-purple-500 to-pink-500 text-white"
                )}>
                  {message.role === 'user' ? 'U' : <Bot className="h-4 w-4" />}
                </div>
                <div className={cn(
                  "flex-1 max-w-[85%]",
                  message.role === 'user' ? "text-right" : ""
                )}>
                  <div className={cn(
                    "inline-block rounded-2xl px-4 py-2 text-sm",
                    message.role === 'user'
                      ? "bg-[#1E3A5F] text-white rounded-br-md"
                      : "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-md"
                  )}>
                    <div className="whitespace-pre-wrap">{message.content}</div>
                  </div>

                  {/* Feature badge */}
                  {message.feature && message.role === 'assistant' && (
                    <div className="mt-1">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400">
                        {message.feature}
                      </span>
                    </div>
                  )}

                  {/* Job link for background operations */}
                  {message.jobId && (
                    <div className="mt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7"
                        onClick={() => {
                          navigate('/jobs');
                          setIsOpen(false);
                        }}
                      >
                        View Job <ExternalLink className="ml-1 h-3 w-3" />
                      </Button>
                    </div>
                  )}

                  {/* Action buttons for successful results */}
                  {message.result?.success && message.result.data && (
                    <div className="mt-2">
                      {(() => {
                        const navUrl = getNavigationUrl(message.feature || '', message.result);
                        if (navUrl) {
                          return (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-7"
                              onClick={() => {
                                navigate(navUrl);
                                setIsOpen(false);
                              }}
                            >
                              View {message.feature?.replace('-', ' ')} <ExternalLink className="ml-1 h-3 w-3" />
                            </Button>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  )}

                  {/* Timestamp */}
                  <div className={cn(
                    "text-[10px] text-gray-400 mt-1",
                    message.role === 'user' ? "text-right" : ""
                  )}>
                    {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}

            {/* Loading indicator */}
            {chatMutation.isPending && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
                  <Bot className="h-4 w-4 text-white" />
                </div>
                <div className="bg-gray-100 dark:bg-gray-800 rounded-2xl rounded-bl-md px-4 py-3">
                  <div className="flex items-center gap-2 text-sm text-gray-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Thinking...
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      {/* Pending Action Confirmation */}
      {pendingAction && (
        <div className="px-4 py-3 border-t border-gray-100 dark:border-gray-800 bg-amber-50 dark:bg-amber-900/20">
          <div className="flex items-center justify-between">
            <div className="text-sm">
              <span className="font-medium text-amber-800 dark:text-amber-200">Confirm action?</span>
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                {pendingAction.skillName.replace(/_/g, ' ')}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                onClick={handleCancel}
                disabled={confirmMutation.isPending}
              >
                <XCircle className="h-3 w-3 mr-1" /> Cancel
              </Button>
              <Button
                size="sm"
                className="h-8 bg-green-600 hover:bg-green-700"
                onClick={() => confirmMutation.mutate()}
                disabled={confirmMutation.isPending}
              >
                {confirmMutation.isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <Check className="h-3 w-3 mr-1" />
                )}
                Confirm
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Input */}
      <div className="p-4 border-t border-gray-100 dark:border-gray-800">
        <div className="flex gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask me anything..."
            disabled={chatMutation.isPending || !!pendingAction}
            className="flex-1 resize-none rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A5F] focus:border-transparent disabled:opacity-50 min-h-[44px] max-h-[120px]"
            rows={1}
          />
          <Button
            onClick={handleSend}
            disabled={!input.trim() || chatMutation.isPending || !!pendingAction}
            className="h-11 w-11 rounded-xl bg-[#1E3A5F] hover:bg-[#2A4A70]"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-[10px] text-gray-400 mt-2 text-center">
          Press Enter to send, Shift+Enter for new line
        </p>
      </div>
    </div>
  );
}
