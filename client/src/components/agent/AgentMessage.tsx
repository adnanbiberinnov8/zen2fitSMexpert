import { cn } from '@/lib/utils';
import { Message } from '@/contexts/AgentContext';
import { Bot, User, Copy, Check } from 'lucide-react';
import { useState, useCallback } from 'react';
import { Button } from '@/components/ui/button';

interface AgentMessageProps {
  message: Message;
}

// Simple markdown renderer for common patterns
function renderMarkdown(content: string): React.ReactNode {
  // Split by code blocks first
  const parts = content.split(/(```[\s\S]*?```)/g);

  return parts.map((part, index) => {
    // Handle code blocks
    if (part.startsWith('```')) {
      const match = part.match(/```(\w*)\n?([\s\S]*?)```/);
      if (match) {
        const [, language, code] = match;
        return (
          <pre
            key={index}
            className="bg-muted rounded-md p-3 my-2 overflow-x-auto text-sm"
          >
            <code className={language ? `language-${language}` : ''}>
              {code.trim()}
            </code>
          </pre>
        );
      }
    }

    // Handle inline formatting
    return (
      <span key={index}>
        {part.split('\n').map((line, lineIndex) => {
          // Headers
          if (line.startsWith('### ')) {
            return <h4 key={lineIndex} className="font-semibold mt-3 mb-1">{line.slice(4)}</h4>;
          }
          if (line.startsWith('## ')) {
            return <h3 key={lineIndex} className="font-semibold text-lg mt-3 mb-1">{line.slice(3)}</h3>;
          }
          if (line.startsWith('# ')) {
            return <h2 key={lineIndex} className="font-bold text-lg mt-3 mb-2">{line.slice(2)}</h2>;
          }

          // Lists
          if (line.match(/^[-*] /)) {
            return (
              <div key={lineIndex} className="flex items-start gap-2 ml-2">
                <span className="text-muted-foreground mt-1.5">•</span>
                <span>{formatInline(line.slice(2))}</span>
              </div>
            );
          }

          // Numbered lists
          const numberedMatch = line.match(/^(\d+)\. /);
          if (numberedMatch) {
            return (
              <div key={lineIndex} className="flex items-start gap-2 ml-2">
                <span className="text-muted-foreground min-w-[1.5rem]">{numberedMatch[1]}.</span>
                <span>{formatInline(line.slice(numberedMatch[0].length))}</span>
              </div>
            );
          }

          // Empty lines
          if (!line.trim()) {
            return <br key={lineIndex} />;
          }

          // Regular paragraphs
          return <p key={lineIndex} className="my-1">{formatInline(line)}</p>;
        })}
      </span>
    );
  });
}

// Format inline elements (bold, italic, code, links)
function formatInline(text: string): React.ReactNode {
  // This is a simplified version - handles basic formatting
  const parts: React.ReactNode[] = [];
  let remaining = text;
  let key = 0;

  while (remaining) {
    // Inline code
    const codeMatch = remaining.match(/^`([^`]+)`/);
    if (codeMatch) {
      parts.push(
        <code key={key++} className="bg-muted px-1 py-0.5 rounded text-sm">
          {codeMatch[1]}
        </code>
      );
      remaining = remaining.slice(codeMatch[0].length);
      continue;
    }

    // Bold
    const boldMatch = remaining.match(/^\*\*([^*]+)\*\*/);
    if (boldMatch) {
      parts.push(<strong key={key++}>{boldMatch[1]}</strong>);
      remaining = remaining.slice(boldMatch[0].length);
      continue;
    }

    // Italic
    const italicMatch = remaining.match(/^\*([^*]+)\*/);
    if (italicMatch) {
      parts.push(<em key={key++}>{italicMatch[1]}</em>);
      remaining = remaining.slice(italicMatch[0].length);
      continue;
    }

    // Link
    const linkMatch = remaining.match(/^\[([^\]]+)\]\(([^)]+)\)/);
    if (linkMatch) {
      parts.push(
        <a
          key={key++}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline hover:no-underline"
        >
          {linkMatch[1]}
        </a>
      );
      remaining = remaining.slice(linkMatch[0].length);
      continue;
    }

    // Regular character
    const nextSpecial = remaining.search(/[`*\[]/);
    if (nextSpecial === -1) {
      parts.push(remaining);
      break;
    } else if (nextSpecial === 0) {
      parts.push(remaining[0]);
      remaining = remaining.slice(1);
    } else {
      parts.push(remaining.slice(0, nextSpecial));
      remaining = remaining.slice(nextSpecial);
    }
  }

  return parts;
}

export function AgentMessage({ message }: AgentMessageProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [message.content]);

  return (
    <div
      className={cn(
        'flex gap-3 p-3 rounded-lg',
        isUser ? 'bg-primary/5' : 'bg-muted/50'
      )}
    >
      <div
        className={cn(
          'flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center',
          isUser ? 'bg-primary text-primary-foreground' : 'bg-[#1E3A5F] text-white'
        )}
      >
        {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm font-medium">
            {isUser ? 'You' : 'CDP Assistant'}
          </span>
          {!isUser && message.content && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0"
              onClick={handleCopy}
            >
              {copied ? (
                <Check className="w-3 h-3 text-green-500" />
              ) : (
                <Copy className="w-3 h-3 text-muted-foreground" />
              )}
            </Button>
          )}
        </div>

        <div className="text-sm prose-sm max-w-none">
          {message.content ? (
            renderMarkdown(message.content)
          ) : (
            <span className="flex items-center gap-1 text-muted-foreground">
              <span className="animate-pulse">Thinking</span>
              <span className="animate-bounce" style={{ animationDelay: '0.1s' }}>.</span>
              <span className="animate-bounce" style={{ animationDelay: '0.2s' }}>.</span>
              <span className="animate-bounce" style={{ animationDelay: '0.3s' }}>.</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
