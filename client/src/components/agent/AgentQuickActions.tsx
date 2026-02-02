import { useAgent, QuickAction } from '@/contexts/AgentContext';
import { Button } from '@/components/ui/button';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Sparkles } from 'lucide-react';

export function AgentQuickActions() {
  const { quickActions, executeQuickAction, isLoading, messages } = useAgent();

  // Don't show quick actions if there are messages or no actions
  if (messages.length > 0 || quickActions.length === 0) {
    return null;
  }

  return (
    <div className="px-4 py-3 border-t bg-muted/30">
      <div className="flex items-center gap-2 mb-2">
        <Sparkles className="w-4 h-4 text-[#1E3A5F]" />
        <span className="text-sm font-medium">Quick Actions</span>
      </div>
      <ScrollArea className="w-full whitespace-nowrap">
        <div className="flex gap-2">
          {quickActions.map((action) => (
            <Button
              key={action.id}
              variant="outline"
              size="sm"
              className="flex-shrink-0 text-xs"
              onClick={() => executeQuickAction(action)}
              disabled={isLoading}
            >
              {action.label}
            </Button>
          ))}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  );
}
