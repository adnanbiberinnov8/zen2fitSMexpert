import { useAgent } from '@/contexts/AgentContext';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { AgentChat } from './AgentChat';
import { AgentInput } from './AgentInput';
import { AgentQuickActions } from './AgentQuickActions';
import { AgentTrigger } from './AgentTrigger';
import { RotateCcw, Bot } from 'lucide-react';

export function AgentPanel() {
  const { isOpen, closePanel, clearHistory, messages } = useAgent();

  return (
    <>
      <AgentTrigger />

      <Sheet open={isOpen} onOpenChange={(open) => !open && closePanel()}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-[420px] p-0 flex flex-col"
        >
          <SheetHeader className="px-4 py-3 border-b bg-[#1E3A5F] text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5" />
                <SheetTitle className="text-white">CDP Assistant</SheetTitle>
              </div>
              {messages.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearHistory}
                  className="text-white/80 hover:text-white hover:bg-white/10 h-8"
                >
                  <RotateCcw className="w-4 h-4 mr-1" />
                  Clear
                </Button>
              )}
            </div>
          </SheetHeader>

          <div className="flex-1 flex flex-col overflow-hidden">
            <AgentChat />
            <AgentQuickActions />
            <AgentInput />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
