import { useAgent } from '@/contexts/AgentContext';
import { Button } from '@/components/ui/button';
import { Bot, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export function AgentTrigger() {
  const { isOpen, togglePanel, messages, isLoading } = useAgent();

  return (
    <Button
      onClick={togglePanel}
      className={cn(
        'fixed bottom-6 right-6 z-50 h-14 w-14 rounded-full shadow-lg transition-all duration-300',
        'bg-[#1E3A5F] hover:bg-[#2A4A70] text-white',
        isOpen && 'rotate-90'
      )}
      size="icon"
    >
      {isOpen ? (
        <X className="h-6 w-6" />
      ) : (
        <>
          <Bot className="h-6 w-6" />
          {/* Pulse indicator when there are messages */}
          {messages.length > 0 && !isOpen && (
            <span className="absolute top-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-white" />
          )}
          {/* Loading indicator */}
          {isLoading && !isOpen && (
            <span className="absolute top-0 right-0 w-3 h-3 bg-orange-500 rounded-full border-2 border-white animate-pulse" />
          )}
        </>
      )}
    </Button>
  );
}
