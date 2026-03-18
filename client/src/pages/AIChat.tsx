/**
 * AI Chat — Content Generation
 *
 * Dedicated page for generating social media content and email templates.
 * Social Media mode: multi-platform selection and content type quick actions.
 * Email mode: routes to creative-director agent for email template generation.
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import {
  Bot,
  Send,
  Sparkles,
  Loader2,
  Check,
  XCircle,
  ExternalLink,
  Trash2,
  Image,
  Film,
  Layers,
  Video,
  BookOpen,
  Instagram,
  Facebook,
  Linkedin,
  Mail,
  Share2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

// TikTok icon (not in lucide)
function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.75a8.18 8.18 0 0 0 4.76 1.52V6.84a4.84 4.84 0 0 1-1-.15Z" />
    </svg>
  );
}

// Types
interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  platform?: string;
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

// Platform definitions
const PLATFORMS = [
  { id: 'instagram', label: 'Instagram', icon: Instagram },
  { id: 'facebook', label: 'Facebook', icon: Facebook },
  { id: 'tiktok', label: 'TikTok', icon: TikTokIcon },
  { id: 'linkedin', label: 'LinkedIn', icon: Linkedin },
] as const;

// Content type definitions
const CONTENT_TYPES = [
  { id: 'post', label: 'Post', icon: Image },
  { id: 'story', label: 'Story', icon: BookOpen },
  { id: 'reel', label: 'Reel', icon: Film },
  { id: 'carousel', label: 'Carousel', icon: Layers },
  { id: 'video', label: 'Video', icon: Video },
] as const;

// localStorage keys
const STORAGE_KEY = 'cdp_social_conversation';

function loadConversation(): Message[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.map((m: any) => ({
        ...m,
        timestamp: new Date(m.timestamp),
      }));
    }
  } catch (e) {
    console.error('Failed to load conversation:', e);
  }
  return [];
}

function saveConversation(messages: Message[]) {
  try {
    const toSave = messages.slice(-50);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch (e) {
    console.error('Failed to save conversation:', e);
  }
}

type ChatMode = 'social' | 'email';

export default function AIChat() {
  const [mode, setMode] = useState<ChatMode>('social');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['instagram']);
  const [contentType, setContentType] = useState('post');
  const [messages, setMessages] = useState<Message[]>(() => loadConversation());
  const [input, setInput] = useState('');
  const [pendingAction, setPendingAction] = useState<Message['pendingAction'] | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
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

  // Scroll to bottom
  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      const viewport = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]');
      if (viewport) {
        viewport.scrollTop = viewport.scrollHeight;
      }
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(scrollToBottom, 50);
    return () => clearTimeout(timer);
  }, [messages, scrollToBottom]);

  // Toggle platform selection
  const togglePlatform = (platformId: string) => {
    setSelectedPlatforms((prev) => {
      if (prev.includes(platformId)) {
        // Don't allow deselecting all
        if (prev.length === 1) return prev;
        return prev.filter((p) => p !== platformId);
      }
      return [...prev, platformId];
    });
  };

  // Agent endpoint based on mode
  const agentEndpoint = mode === 'email' ? 'creative-director' : 'social-media';

  // Chat mutation
  const chatMutation = useMutation({
    mutationFn: async ({
      message,
      context,
    }: {
      message: string;
      context?: Record<string, any>;
    }) => {
      const conversationHistory = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const response = await fetch(`/api/feature-agents/${agentEndpoint}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message,
          conversationHistory,
          context: context || { source: mode === 'email' ? 'email-page' : 'social-media-page' },
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to send message');
      }

      return response.json();
    },
  });

  // Confirm action mutation
  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!pendingAction) throw new Error('No pending action');

      const response = await fetch(`/api/feature-agents/${agentEndpoint}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          skillName: pendingAction.skillName,
          params: pendingAction.params,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to confirm action');
      }

      return response.json();
    },
    onSuccess: (data) => {
      const result = data.data;

      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}`,
          role: 'assistant',
          content: result.success ? `Done! ${result.message}` : `Failed: ${result.message}`,
          timestamp: new Date(),
          platform: 'social-media',
          result,
        },
      ]);

      setPendingAction(null);
      setTimeout(scrollToBottom, 100);

      if (result.success) {
        queryClient.invalidateQueries({ queryKey: ['/api/social-media'] });
        toast({
          title: 'Action completed',
          description: 'Content generated successfully',
        });
      }
    },
    onError: (error: Error) => {
      toast({
        title: 'Action failed',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const handleSend = useCallback(async () => {
    const trimmedInput = input.trim();
    if (!trimmedInput || isGenerating) return;
    if (mode === 'social' && selectedPlatforms.length === 0) return;

    // Add user message
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}`,
        role: 'user',
        content: trimmedInput,
        timestamp: new Date(),
      },
    ]);

    setInput('');
    setIsGenerating(true);
    setTimeout(scrollToBottom, 50);

    try {
      if (mode === 'email') {
        // Email mode — single request to creative-director
        const data = await chatMutation.mutateAsync({
          message: trimmedInput,
          context: { source: 'email-page' },
        });

        const response = data.data;

        const assistantMessage: Message = {
          id: `msg-${Date.now()}-email`,
          role: 'assistant',
          content: response.message,
          timestamp: new Date(),
          platform: 'email',
          result: response.result,
          jobId: response.jobId,
          pendingAction: response.pendingAction,
        };

        setMessages((prev) => [...prev, assistantMessage]);
        setTimeout(scrollToBottom, 100);

        if (response.pendingAction) {
          setPendingAction(response.pendingAction);
        }

        if (response.jobId) {
          queryClient.invalidateQueries({ queryKey: ['/api/system-jobs'] });
        }

        if (response.result?.success) {
          queryClient.invalidateQueries({ queryKey: ['/api/email-templates'] });
        }
      } else {
        // Social media mode — generate for each selected platform sequentially
        for (const platform of selectedPlatforms) {
          const enhancedMessage = `Create a ${contentType} for ${platform} about: ${trimmedInput}`;

          const data = await chatMutation.mutateAsync({
            message: enhancedMessage,
            context: { source: 'social-media-page', platform, contentType },
          });

          const response = data.data;

          const assistantMessage: Message = {
            id: `msg-${Date.now()}-${platform}`,
            role: 'assistant',
            content: response.message,
            timestamp: new Date(),
            platform,
            result: response.result,
            jobId: response.jobId,
            pendingAction: response.pendingAction,
          };

          setMessages((prev) => [...prev, assistantMessage]);
          setTimeout(scrollToBottom, 100);

          if (response.pendingAction) {
            setPendingAction(response.pendingAction);
          }

          if (response.jobId) {
            queryClient.invalidateQueries({ queryKey: ['/api/system-jobs'] });
          }

          if (response.result?.success) {
            queryClient.invalidateQueries({ queryKey: ['/api/social-media'] });
          }
        }
      }
    } catch (error: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}`,
          role: 'assistant',
          content: `Sorry, I encountered an error: ${error.message}`,
          timestamp: new Date(),
        },
      ]);
      setTimeout(scrollToBottom, 100);
    } finally {
      setIsGenerating(false);
    }
  }, [input, isGenerating, mode, selectedPlatforms, contentType, chatMutation, scrollToBottom]);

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
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: 'Action cancelled. What else can I help you with?',
        timestamp: new Date(),
      },
    ]);
    setTimeout(scrollToBottom, 100);
  };

  // Platform label for badge
  const getPlatformLabel = (id: string) => {
    if (id === 'email') return 'Email Template';
    return PLATFORMS.find((p) => p.id === id)?.label || id;
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6 py-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center">
              <Bot className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                AI Content Studio
                <Sparkles className="h-4 w-4 text-yellow-500" />
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Generate social media content and email templates with AI
              </p>
            </div>
          </div>
          {messages.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleClearHistory}
              className="text-gray-500"
            >
              <Trash2 className="h-4 w-4 mr-1" />
              Clear
            </Button>
          )}
        </div>

        {/* Mode Toggle */}
        <div className="mb-3">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">
            Channel
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setMode('social')}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-all',
                mode === 'social'
                  ? 'bg-primary text-white border-primary shadow-sm'
                  : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-primary/50 hover:text-primary'
              )}
            >
              <Share2 className="h-4 w-4" />
              Social Media
            </button>
            <button
              onClick={() => setMode('email')}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-all',
                mode === 'email'
                  ? 'bg-primary text-white border-primary shadow-sm'
                  : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-primary/50 hover:text-primary'
              )}
            >
              <Mail className="h-4 w-4" />
              Email Template
            </button>
          </div>
        </div>

        {/* Platform Selection — Social only */}
        {mode === 'social' && (
          <div className="mb-3">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">
              Platforms
            </p>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((platform) => {
                const Icon = platform.icon;
                const isSelected = selectedPlatforms.includes(platform.id);
                return (
                  <button
                    key={platform.id}
                    onClick={() => togglePlatform(platform.id)}
                    className={cn(
                      'flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-all',
                      isSelected
                        ? 'bg-primary text-white border-primary shadow-sm'
                        : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-primary/50 hover:text-primary'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {platform.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Content Type Selection — Social only */}
        {mode === 'social' && (
          <div>
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">
              Content Type
            </p>
            <div className="flex flex-wrap gap-2">
              {CONTENT_TYPES.map((type) => {
                const Icon = type.icon;
                const isSelected = contentType === type.id;
                return (
                  <button
                    key={type.id}
                    onClick={() => setContentType(type.id)}
                    className={cn(
                      'flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm transition-all',
                      isSelected
                        ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                        : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-purple-400 hover:text-purple-600'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {type.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Messages Area */}
      <ScrollArea className="flex-1 p-6" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-primary/10 to-purple-100 dark:to-purple-900/20 flex items-center justify-center mb-6">
              <Sparkles className="h-10 w-10 text-primary" />
            </div>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-2">
              {mode === 'email' ? 'Create Email Template' : 'Create Social Media Content'}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-8 max-w-md">
              {mode === 'email'
                ? 'Describe the email you want to create and AI will generate a full template with images, content, and styling.'
                : 'Select your platforms and content type above, then describe what you want to create. AI will generate optimized content for each platform.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-lg">
              {(mode === 'email'
                ? [
                    'Welcome email for new subscribers',
                    'Summer sale promotion campaign',
                    'New product launch announcement',
                    'Monthly newsletter with updates',
                  ]
                : [
                    'Summer sale promotion with vibrant colors',
                    'New product launch announcement',
                    'Behind the scenes at our workshop',
                    'Customer testimonial spotlight',
                  ]
              ).map((suggestion, i) => (
                <button
                  key={i}
                  onClick={() => setInput(suggestion)}
                  className="text-left px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-sm text-gray-700 dark:text-gray-300 transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4 max-w-3xl mx-auto">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  'flex gap-3',
                  message.role === 'user' ? 'flex-row-reverse' : ''
                )}
              >
                <div
                  className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0',
                    message.role === 'user'
                      ? 'bg-primary text-white'
                      : 'bg-gradient-to-br from-purple-500 to-pink-500 text-white'
                  )}
                >
                  {message.role === 'user' ? 'U' : <Bot className="h-4 w-4" />}
                </div>
                <div
                  className={cn(
                    'flex-1 max-w-[85%]',
                    message.role === 'user' ? 'text-right' : ''
                  )}
                >
                  <div
                    className={cn(
                      'inline-block rounded-2xl px-4 py-2 text-sm',
                      message.role === 'user'
                        ? 'bg-primary text-white rounded-br-md'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-md'
                    )}
                  >
                    <div className="whitespace-pre-wrap">{message.content}</div>
                  </div>

                  {/* Platform badge */}
                  {message.platform && message.role === 'assistant' && (
                    <div className="mt-1">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400">
                        {getPlatformLabel(message.platform)}
                      </span>
                    </div>
                  )}

                  {/* Job link */}
                  {message.jobId && (
                    <div className="mt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7"
                        onClick={() => navigate('/jobs')}
                      >
                        View Job <ExternalLink className="ml-1 h-3 w-3" />
                      </Button>
                    </div>
                  )}

                  {/* Action buttons for successful results */}
                  {message.result?.success && message.result.data && (
                    <div className="mt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7"
                        onClick={() => {
                          if (message.platform === 'email') {
                            const templateId = message.result?.data?.templateId;
                            navigate(templateId ? `/email-builder/${templateId}` : '/campaigns');
                          } else {
                            navigate('/social-media');
                          }
                        }}
                      >
                        {message.platform === 'email' ? 'Open Email Builder' : 'View in Gallery'}{' '}
                        <ExternalLink className="ml-1 h-3 w-3" />
                      </Button>
                    </div>
                  )}

                  {/* Timestamp */}
                  <div
                    className={cn(
                      'text-[10px] text-gray-400 mt-1',
                      message.role === 'user' ? 'text-right' : ''
                    )}
                  >
                    {message.timestamp.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              </div>
            ))}

            {/* Loading indicator */}
            {isGenerating && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
                  <Bot className="h-4 w-4 text-white" />
                </div>
                <div className="bg-gray-100 dark:bg-gray-800 rounded-2xl rounded-bl-md px-4 py-3">
                  <div className="flex items-center gap-2 text-sm text-gray-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating content...
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      {/* Pending Action Confirmation */}
      {pendingAction && (
        <div className="px-6 py-3 border-t border-gray-100 dark:border-gray-800 bg-amber-50 dark:bg-amber-900/20">
          <div className="flex items-center justify-between max-w-3xl mx-auto">
            <div className="text-sm">
              <span className="font-medium text-amber-800 dark:text-amber-200">
                Confirm action?
              </span>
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

      {/* Input Area */}
      <div className="border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6 py-4">
        <div className="max-w-3xl mx-auto">
          <div className="flex gap-3">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                mode === 'email'
                  ? 'Describe the email template you want to create...'
                  : `Describe your ${contentType} for ${selectedPlatforms.map((p) => getPlatformLabel(p)).join(' + ')}...`
              }
              disabled={isGenerating || !!pendingAction}
              className="flex-1 resize-none rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent disabled:opacity-50 min-h-[48px] max-h-[120px]"
              rows={1}
            />
            <Button
              onClick={handleSend}
              disabled={!input.trim() || isGenerating || !!pendingAction || (mode === 'social' && selectedPlatforms.length === 0)}
              className="h-12 w-12 rounded-xl bg-primary hover:bg-primary/90"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex items-center justify-between mt-2">
            <p className="text-[10px] text-gray-400">
              Press Enter to send, Shift+Enter for new line
            </p>
            {mode === 'social' && selectedPlatforms.length > 1 && (
              <p className="text-[10px] text-primary font-medium">
                Will generate {selectedPlatforms.length} posts (one per platform)
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
