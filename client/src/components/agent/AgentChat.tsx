import { useRef, useEffect } from 'react';
import { useAgent } from '@/contexts/AgentContext';
import { AgentMessage } from './AgentMessage';
import { ScrollArea } from '@/components/ui/scroll-area';
import { MessageSquare } from 'lucide-react';

export function AgentChat() {
  const { messages } = useAgent();
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-full bg-[#1E3A5F]/10 flex items-center justify-center mb-4">
          <MessageSquare className="w-8 h-8 text-[#1E3A5F]" />
        </div>
        <h3 className="font-semibold text-lg mb-2">CDP Assistant</h3>
        <p className="text-muted-foreground text-sm max-w-[280px]">
          Ask me anything about the Customer Data Platform. I can help with segmentation,
          campaigns, workflows, and more.
        </p>
      </div>
    );
  }

  return (
    <ScrollArea className="flex-1 p-4" ref={scrollRef}>
      <div className="space-y-4">
        {messages.map((message) => (
          <AgentMessage key={message.id} message={message} />
        ))}
      </div>
    </ScrollArea>
  );
}
