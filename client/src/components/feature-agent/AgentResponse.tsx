/**
 * Agent Response Component
 *
 * Displays AI agent responses with markdown formatting and action cards
 */

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Bot, User, Copy, Check, AlertCircle, Loader2 } from 'lucide-react';
import { AgentActionCard } from './AgentActionCard';
import type { AgentMessage, AgentActionResult, PendingAction } from './types';
import { cn } from '@/lib/utils';

interface AgentResponseProps {
  message: AgentMessage;
  pendingAction?: PendingAction | null;
  onConfirm?: () => void;
  onCancel?: () => void;
  isConfirming?: boolean;
}

export function AgentResponse({
  message,
  pendingAction,
  onConfirm,
  onCancel,
  isConfirming
}: AgentResponseProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Simple markdown-like formatting
  const formatContent = (content: string) => {
    // Split by code blocks first
    const parts = content.split(/(```[\s\S]*?```)/g);

    return parts.map((part, index) => {
      // Code block
      if (part.startsWith('```')) {
        const code = part.replace(/```\w*\n?/g, '').replace(/```$/g, '');
        return (
          <pre key={index} className="bg-gray-100 rounded p-2 text-xs overflow-x-auto my-2">
            <code>{code}</code>
          </pre>
        );
      }

      // Regular text with inline formatting
      return (
        <span key={index}>
          {part.split('\n').map((line, lineIndex) => {
            // Headers
            if (line.startsWith('### ')) {
              return <h4 key={lineIndex} className="font-semibold text-sm mt-2 mb-1">{line.slice(4)}</h4>;
            }
            if (line.startsWith('## ')) {
              return <h3 key={lineIndex} className="font-semibold mt-2 mb-1">{line.slice(3)}</h3>;
            }
            if (line.startsWith('# ')) {
              return <h2 key={lineIndex} className="font-bold mt-2 mb-1">{line.slice(2)}</h2>;
            }

            // List items
            if (line.startsWith('- ') || line.startsWith('* ')) {
              return (
                <div key={lineIndex} className="flex items-start gap-2 ml-2">
                  <span className="text-gray-400">•</span>
                  <span>{formatInline(line.slice(2))}</span>
                </div>
              );
            }

            // Regular paragraph
            if (line.trim()) {
              return <p key={lineIndex} className="my-1">{formatInline(line)}</p>;
            }

            return <br key={lineIndex} />;
          })}
        </span>
      );
    });
  };

  // Inline formatting (bold, code, etc.)
  const formatInline = (text: string) => {
    // Replace **bold** with <strong>
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={index} className="bg-gray-100 px-1 rounded text-xs">{part.slice(1, -1)}</code>;
      }
      return part;
    });
  };

  return (
    <div className={cn('flex gap-3', isUser ? 'flex-row-reverse' : 'flex-row')}>
      {/* Avatar */}
      <div
        className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center shrink-0',
          isUser ? 'bg-blue-100' : 'bg-purple-100'
        )}
      >
        {isUser ? (
          <User className="h-4 w-4 text-blue-600" />
        ) : (
          <Bot className="h-4 w-4 text-purple-600" />
        )}
      </div>

      {/* Message content */}
      <div className={cn('flex-1 max-w-[85%]', isUser ? 'text-right' : 'text-left')}>
        <div
          className={cn(
            'inline-block rounded-lg px-4 py-2 text-sm',
            isUser
              ? 'bg-blue-500 text-white'
              : 'bg-gray-100 text-gray-900'
          )}
        >
          {isUser ? (
            <span>{message.content}</span>
          ) : (
            <div className="prose prose-sm max-w-none">
              {formatContent(message.content)}
            </div>
          )}
        </div>

        {/* Copy button for assistant messages */}
        {!isUser && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 mt-1"
            onClick={handleCopy}
          >
            {copied ? (
              <Check className="h-3 w-3 text-green-500" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
          </Button>
        )}

        {/* Action result card */}
        {message.result && (
          <div className="mt-2">
            <AgentActionCard
              success={message.result.success}
              message={message.result.message}
              data={message.result.data}
              actions={message.result.actions}
            />
          </div>
        )}

        {/* Pending action confirmation */}
        {pendingAction && !isUser && (
          <Card className="mt-2 border-amber-300 bg-amber-50">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <AlertCircle className="h-5 w-5 text-amber-500" />
                <span className="font-medium text-amber-700">Confirmation Required</span>
                <Badge variant="outline" className="text-xs">{pendingAction.skillName}</Badge>
              </div>

              {/* Preview of what will be created */}
              <div className="mb-3 p-2 bg-white rounded border border-amber-200 text-xs">
                <pre className="overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(pendingAction.preview, null, 2)}
                </pre>
              </div>

              {/* Confirm/Cancel buttons */}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={onConfirm}
                  disabled={isConfirming}
                  className="bg-green-600 hover:bg-green-700"
                  data-testid="confirm-action-button"
                >
                  {isConfirming ? (
                    <>
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    'Confirm'
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onCancel}
                  disabled={isConfirming}
                  data-testid="cancel-action-button"
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
