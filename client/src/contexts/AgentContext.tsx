import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { useLocation } from 'wouter';

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export interface QuickAction {
  id: string;
  label: string;
  prompt: string;
  icon?: string;
}

export interface PageContext {
  page: string;
  data?: Record<string, any>;
}

interface AgentState {
  isOpen: boolean;
  messages: Message[];
  isLoading: boolean;
  conversationId: string | null;
  quickActions: QuickAction[];
  pageContext: PageContext;
  error: string | null;
}

interface AgentContextValue extends AgentState {
  togglePanel: () => void;
  openPanel: () => void;
  closePanel: () => void;
  sendMessage: (content: string) => Promise<void>;
  executeQuickAction: (action: QuickAction) => Promise<void>;
  clearHistory: () => void;
  setPageContext: (context: PageContext) => void;
}

const AgentContext = createContext<AgentContextValue | null>(null);

function generateId(): string {
  return Math.random().toString(36).substring(2, 15);
}

export function AgentProvider({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [state, setState] = useState<AgentState>({
    isOpen: false,
    messages: [],
    isLoading: false,
    conversationId: null,
    quickActions: [],
    pageContext: { page: 'dashboard' },
    error: null
  });

  const abortControllerRef = useRef<AbortController | null>(null);

  // Fetch quick actions when page changes
  useEffect(() => {
    const fetchQuickActions = async () => {
      try {
        const response = await fetch(`/api/agent/quick-actions?page=${encodeURIComponent(location)}`);
        if (response.ok) {
          const data = await response.json();
          setState(prev => ({ ...prev, quickActions: data.data || [] }));
        }
      } catch (error) {
        console.error('Failed to fetch quick actions:', error);
      }
    };

    fetchQuickActions();
    setState(prev => ({
      ...prev,
      pageContext: { ...prev.pageContext, page: location }
    }));
  }, [location]);

  const togglePanel = useCallback(() => {
    setState(prev => ({ ...prev, isOpen: !prev.isOpen }));
  }, []);

  const openPanel = useCallback(() => {
    setState(prev => ({ ...prev, isOpen: true }));
  }, []);

  const closePanel = useCallback(() => {
    setState(prev => ({ ...prev, isOpen: false }));
  }, []);

  const sendMessage = useCallback(async (content: string) => {
    if (!content.trim() || state.isLoading) return;

    // Cancel any ongoing request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const userMessage: Message = {
      id: generateId(),
      role: 'user',
      content,
      timestamp: new Date()
    };

    setState(prev => ({
      ...prev,
      messages: [...prev.messages, userMessage],
      isLoading: true,
      error: null
    }));

    // Create placeholder for assistant message
    const assistantMessageId = generateId();
    setState(prev => ({
      ...prev,
      messages: [
        ...prev.messages,
        {
          id: assistantMessageId,
          role: 'assistant',
          content: '',
          timestamp: new Date()
        }
      ]
    }));

    abortControllerRef.current = new AbortController();

    try {
      const response = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          conversationId: state.conversationId,
          message: content,
          pageContext: state.pageContext.page,
          additionalContext: state.pageContext.data
        }),
        signal: abortControllerRef.current.signal
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Request failed' }));
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }

      // Handle SSE streaming
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      let fullContent = '';
      let newConversationId = state.conversationId;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));

              if (data.conversationId && !newConversationId) {
                newConversationId = data.conversationId;
              }

              if (data.content) {
                fullContent += data.content;
                setState(prev => ({
                  ...prev,
                  conversationId: newConversationId,
                  messages: prev.messages.map(msg =>
                    msg.id === assistantMessageId
                      ? { ...msg, content: fullContent }
                      : msg
                  )
                }));
              }

              if (data.error) {
                throw new Error(data.error);
              }
            } catch (e) {
              // Skip invalid JSON
            }
          }
        }
      }

      setState(prev => ({
        ...prev,
        conversationId: newConversationId,
        isLoading: false
      }));

    } catch (error: any) {
      if (error.name === 'AbortError') {
        return;
      }

      console.error('Chat error:', error);

      setState(prev => ({
        ...prev,
        isLoading: false,
        error: error.message || 'Failed to send message',
        messages: prev.messages.map(msg =>
          msg.id === assistantMessageId
            ? { ...msg, content: `Error: ${error.message || 'Failed to get response'}` }
            : msg
        )
      }));
    }
  }, [state.isLoading, state.conversationId, state.pageContext]);

  const executeQuickAction = useCallback(async (action: QuickAction) => {
    await sendMessage(action.prompt);
  }, [sendMessage]);

  const clearHistory = useCallback(() => {
    // Cancel any ongoing request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    setState(prev => ({
      ...prev,
      messages: [],
      conversationId: null,
      isLoading: false,
      error: null
    }));
  }, []);

  const setPageContext = useCallback((context: PageContext) => {
    setState(prev => ({
      ...prev,
      pageContext: context
    }));
  }, []);

  const value: AgentContextValue = {
    ...state,
    togglePanel,
    openPanel,
    closePanel,
    sendMessage,
    executeQuickAction,
    clearHistory,
    setPageContext
  };

  return (
    <AgentContext.Provider value={value}>
      {children}
    </AgentContext.Provider>
  );
}

export function useAgent(): AgentContextValue {
  const context = useContext(AgentContext);
  if (!context) {
    throw new Error('useAgent must be used within an AgentProvider');
  }
  return context;
}

// Hook for setting page-specific context
export function useAgentContext(page: string, data?: Record<string, any>) {
  const { setPageContext } = useAgent();

  useEffect(() => {
    setPageContext({ page, data });
  }, [page, JSON.stringify(data), setPageContext]);
}
