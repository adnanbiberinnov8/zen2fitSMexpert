import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronDown, Trash2, Mail, Clock } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

interface TestEmailChunk {
  _id: string;
  emails: string[];
  label?: string;
  lastUsedAt: string;
  createdAt: string;
}

interface TestEmailChunkSelectorProps {
  value: string;
  onChange: (value: string) => void;
  onSaveChunk?: (emails: string[]) => void;
  className?: string;
}

export function TestEmailChunkSelector({ 
  value, 
  onChange, 
  className 
}: TestEmailChunkSelectorProps) {
  const [open, setOpen] = useState(false);

  const { data: chunksData } = useQuery<{ success: boolean; data: TestEmailChunk[] }>({
    queryKey: ['/api/test-email-chunks'],
  });

  const deleteChunkMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest(`/api/test-email-chunks/${id}`, 'DELETE');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/test-email-chunks'] });
    },
  });

  const markUsedMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest(`/api/test-email-chunks/${id}/use`, 'PATCH');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/test-email-chunks'] });
    },
  });

  const chunks = chunksData?.data || [];

  const handleSelectChunk = (chunk: TestEmailChunk) => {
    onChange(chunk.emails.join(', '));
    markUsedMutation.mutate(chunk._id);
    setOpen(false);
  };

  const handleDeleteChunk = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    deleteChunkMutation.mutate(id);
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const truncateEmails = (emails: string[], maxLength: number = 50) => {
    const joined = emails.join(', ');
    if (joined.length <= maxLength) return joined;
    return joined.substring(0, maxLength) + '...';
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between">
        <Label htmlFor="test-emails">Email Addresses</Label>
        {chunks.length > 0 && (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button 
                variant="ghost" 
                size="sm" 
                className="h-7 text-xs text-muted-foreground hover:text-foreground"
              >
                <Clock className="h-3 w-3 mr-1" />
                Recent ({chunks.length})
                <ChevronDown className="h-3 w-3 ml-1" />
              </Button>
            </PopoverTrigger>
            <PopoverContent 
              className="w-96 p-0" 
              align="end"
              sideOffset={4}
            >
              <div className="p-2 border-b">
                <p className="text-sm font-medium">Saved Email Groups</p>
                <p className="text-xs text-muted-foreground">Click to use, or enter new emails below</p>
              </div>
              <div className="max-h-64 overflow-y-auto">
                {chunks.map((chunk) => (
                  <div
                    key={chunk._id}
                    className="flex items-center justify-between px-3 py-2 hover:bg-muted cursor-pointer group"
                    onClick={() => handleSelectChunk(chunk)}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Mail className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                        <span className="text-sm truncate">
                          {chunk.label || truncateEmails(chunk.emails)}
                        </span>
                      </div>
                      {chunk.label && (
                        <p className="text-xs text-muted-foreground ml-5 truncate">
                          {truncateEmails(chunk.emails, 40)}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground ml-5">
                        {chunk.emails.length} email{chunk.emails.length !== 1 ? 's' : ''} · Last used {formatDate(chunk.lastUsedAt)}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 opacity-0 group-hover:opacity-100 flex-shrink-0"
                      onClick={(e) => handleDeleteChunk(e, chunk._id)}
                      disabled={deleteChunkMutation.isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </div>
      <Textarea
        id="test-emails"
        placeholder="email1@example.com, email2@example.com"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
      />
      <p className="text-xs text-gray-500">
        Separate multiple addresses with commas. Successfully sent emails will be saved.
      </p>
    </div>
  );
}

export async function saveTestEmailChunk(emails: string[]): Promise<void> {
  if (emails.length === 0) return;
  
  try {
    await apiRequest('/api/test-email-chunks', 'POST', { emails });
    queryClient.invalidateQueries({ queryKey: ['/api/test-email-chunks'] });
  } catch (error) {
    console.error('Failed to save test email chunk:', error);
  }
}
