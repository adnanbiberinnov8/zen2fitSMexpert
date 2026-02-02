/**
 * Feature Agent Component
 *
 * AI assistant embedded in feature pages for segments, workflows, and campaigns.
 * Provides a collapsible chat interface that can create and manage entities.
 */

import { useState, useRef, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Bot, ChevronDown, ChevronUp, Sparkles, Trash2 } from 'lucide-react';
import { AgentInput } from './AgentInput';
import { AgentResponse } from './AgentResponse';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { FeatureAgentProps, AgentMessage, AgentResponse as AgentResponseType, PendingAction } from './types';

// Placeholder messages by feature
const PLACEHOLDERS: Record<string, string> = {
  segments: 'Create a segment for users who spent over 500 EUR...',
  workflows: 'Create a welcome workflow with 3 emails spaced 3 days apart...',
  campaigns: 'Create a campaign for the VIP segment using the Holiday template...',
  'email-builder': 'Create a promotional email template for our summer sale with hero banner and product grid...'
};

// Feature descriptions
const FEATURE_DESCRIPTIONS: Record<string, string> = {
  segments: 'I can help you create, preview, and manage user segments.',
  workflows: 'I can help you build automated email workflows.',
  campaigns: 'I can help you create and manage email campaigns.',
  'email-builder': 'I can help you create newsletter templates with hero banners, text, products, and more.'
};

export function FeatureAgent({ feature, context, onActionComplete }: FeatureAgentProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  // Chat mutation
  const chatMutation = useMutation({
    mutationFn: async (message: string) => {
      // Include result data in conversation history for context
      const conversationHistory = messages.map(m => {
        let content = m.content;
        // If there's result data with useful context, append it
        if (m.result?.data && m.role === 'assistant') {
          const data = m.result.data;
          // Include parsedIntent if present (from search_segments_by_intent)
          if (data.parsedIntent) {
            content += `\n\n[Context: User intent was parsed as - fields: ${JSON.stringify(data.parsedIntent.fields)}, operator: ${data.parsedIntent.operator}, value: ${data.parsedIntent.value}]`;
          }
          // Include suggested rules if present
          if (data.suggestedRules) {
            content += `\n[Suggested rules: ${JSON.stringify(data.suggestedRules)}]`;
          }
        }
        return {
          role: m.role,
          content
        };
      });

      const response = await fetch(`/api/feature-agents/${feature}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          conversationHistory,
          context
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to send message');
      }

      return response.json();
    },
    onSuccess: (data) => {
      const response = data.data as AgentResponseType;

      // Add assistant message
      const assistantMessage: AgentMessage = {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: response.message,
        timestamp: new Date(),
        result: response.result,
        pendingAction: response.pendingAction
      };

      setMessages(prev => [...prev, assistantMessage]);

      // If there's a pending action, store it
      if (response.pendingAction) {
        setPendingAction(response.pendingAction);
      }

      // If action completed successfully, notify parent
      if (response.result?.success && onActionComplete) {
        onActionComplete(response.result);
      }
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive'
      });

      // Add error message
      setMessages(prev => [...prev, {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: `I encountered an error: ${error.message}. Please try again.`,
        timestamp: new Date()
      }]);
    }
  });

  // Confirm action mutation
  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!pendingAction) throw new Error('No pending action');

      const response = await fetch(`/api/feature-agents/${feature}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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

      // Add result message
      setMessages(prev => [...prev, {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: result.success
          ? `Done! ${result.message}`
          : `Action failed: ${result.message}`,
        timestamp: new Date(),
        result
      }]);

      // Clear pending action
      setPendingAction(null);

      // Update last message to remove pending action
      setMessages(prev => prev.map((m, i) =>
        i === prev.length - 2 ? { ...m, pendingAction: undefined } : m
      ));

      // Notify parent
      if (result.success && onActionComplete) {
        onActionComplete(result);
      }
    },
    onError: (error: Error) => {
      toast({
        title: 'Action Failed',
        description: error.message,
        variant: 'destructive'
      });
    }
  });

  // Scroll to bottom when messages change
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = (message: string) => {
    // Add user message
    setMessages(prev => [...prev, {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: message,
      timestamp: new Date()
    }]);

    // Send to API
    chatMutation.mutate(message);
  };

  const handleConfirm = () => {
    confirmMutation.mutate();
  };

  const handleCancel = () => {
    setPendingAction(null);

    // Update last message to remove pending action
    setMessages(prev => prev.map((m, i) =>
      i === prev.length - 1 ? { ...m, pendingAction: undefined } : m
    ));

    // Add cancellation message
    setMessages(prev => [...prev, {
      id: `msg-${Date.now()}`,
      role: 'assistant',
      content: 'Action cancelled. What else can I help you with?',
      timestamp: new Date()
    }]);
  };

  const handleClearChat = () => {
    setMessages([]);
    setPendingAction(null);
  };

  return (
    <Card className="mb-4 border-purple-200 bg-gradient-to-r from-purple-50/50 to-pink-50/50">
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer hover:bg-purple-50/50 transition-colors py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
                  <Bot className="h-4 w-4 text-white" />
                </div>
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    AI Assistant
                    <Sparkles className="h-3 w-3 text-purple-500" />
                  </CardTitle>
                  {!isExpanded && (
                    <p className="text-xs text-gray-500">{FEATURE_DESCRIPTIONS[feature]}</p>
                  )}
                </div>
              </div>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>
          </CardHeader>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="pt-0 pb-4">
            {/* Messages area */}
            <ScrollArea
              className={cn(
                'rounded-lg border bg-white p-4 mb-3',
                messages.length > 0 ? 'h-[300px]' : 'h-[100px]'
              )}
              ref={scrollRef}
            >
              {messages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                  <p>{FEATURE_DESCRIPTIONS[feature]} Ask me anything!</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((message, index) => (
                    <AgentResponse
                      key={message.id}
                      message={message}
                      pendingAction={
                        index === messages.length - 1 && pendingAction
                          ? pendingAction
                          : null
                      }
                      onConfirm={handleConfirm}
                      onCancel={handleCancel}
                      isConfirming={confirmMutation.isPending}
                    />
                  ))}
                </div>
              )}
            </ScrollArea>

            {/* Input area */}
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <AgentInput
                  onSend={handleSend}
                  isLoading={chatMutation.isPending}
                  placeholder={PLACEHOLDERS[feature]}
                  disabled={!!pendingAction}
                />
              </div>
              {messages.length > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-gray-400 hover:text-red-500"
                  onClick={handleClearChat}
                  title="Clear chat"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* Pending action indicator */}
            {pendingAction && (
              <p className="text-xs text-amber-600 mt-2">
                Waiting for confirmation before proceeding...
              </p>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
