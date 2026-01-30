import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { 
  ArrowLeft,
  Plus, 
  GitBranch, 
  Play, 
  Pause, 
  Trash2, 
  Save,
  Clock,
  Mail,
  ChevronDown,
  ChevronUp,
  Loader2,
  GripVertical,
  Users,
  Check,
  ChevronsUpDown,
  Search,
  Zap,
  Braces,
  Copy,
  ShoppingCart,
  User,
  MoreVertical,
  RotateCcw,
  Send
} from "lucide-react";
import { cn } from "@/lib/utils";
import { RichTextEditor } from "@/components/RichTextEditor";
import { TestEmailChunkSelector, saveTestEmailChunk } from "@/components/TestEmailChunkSelector";

// Supported languages for workflow localization
const WORKFLOW_LANGUAGES = [
  { code: 'default', name: 'Default', flag: '🌐' },
  { code: 'ro', name: 'Romanian', flag: '🇷🇴' },
  { code: 'sr', name: 'Serbian', flag: '🇷🇸' },
  { code: 'hr', name: 'Croatian', flag: '🇭🇷' },
  { code: 'sl', name: 'Slovenian', flag: '🇸🇮' },
  { code: 'bg', name: 'Bulgarian', flag: '🇧🇬' },
] as const;

type WorkflowLanguageCode = typeof WORKFLOW_LANGUAGES[number]['code'];

interface LocalizedContent {
  title?: string;
  message?: string;
  ctaName?: string;
  ctaLink?: string;
}

interface WorkflowStep {
  _id?: string;
  order: number;
  name: string;
  delayAmount: number;
  delayUnit: 'hours' | 'days' | 'weeks';
  sendgridTemplateId: string;
  sendgridTemplateName?: string;
  subject?: string;
  fromEmail?: string;
  fromName?: string;
  contentTitle?: string;
  contentMessage?: string;
  contentCtaName?: string;
  contentCtaLink?: string;
  localizedContent?: Record<string, LocalizedContent>;
}

interface Workflow {
  _id: string;
  name: string;
  description?: string;
  segmentId: string; // Required - workflows are segment-based
  fromName?: string; // Workflow-level sender name
  fromEmail?: string; // Workflow-level sender email
  steps: WorkflowStep[];
  status: 'draft' | 'active' | 'paused' | 'archived';
  stats: {
    totalRuns: number;
    activeRuns: number;
    completedRuns: number;
    totalMessagesSent: number;
    totalMessagesFailed: number;
  };
  createdAt: string;
  updatedAt: string;
}

interface WorkflowRun {
  _id: string;
  userId: string;
  userEmail: string;
  status: string;
  currentStepIndex: number;
  startedAt: string;
  completedAt?: string;
  triggerData?: {
    source?: string;
    segmentId?: string;
  };
}

interface WorkflowMessage {
  _id: string;
  workflowRunId: string;
  stepIndex: number;
  userEmail: string;
  sendgridTemplateId: string;
  sendgridTemplateName?: string;
  status: 'pending' | 'sent' | 'failed' | 'cancelled';
  scheduledFor: string;
  sentAt?: string;
  error?: string;
  createdAt: string;
}

type ActivityItem = 
  | { type: 'entry'; data: WorkflowRun; timestamp: Date }
  | { type: 'message'; data: WorkflowMessage; timestamp: Date };

function formatRelativeTime(date: string | Date): string {
  const now = new Date();
  const then = new Date(date);
  const diffMs = now.getTime() - then.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return then.toLocaleDateString();
}

const statusColors: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-700',
  active: 'bg-green-100 text-green-700',
  paused: 'bg-yellow-100 text-yellow-700',
  archived: 'bg-red-100 text-red-700',
};

function VariableRow({ variable, description }: { variable: string; description: string }) {
  const [copied, setCopied] = useState(false);
  
  const copyVariable = () => {
    navigator.clipboard.writeText(`{{${variable}}}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  
  return (
    <div 
      className="flex items-center justify-between group cursor-pointer hover:bg-accent/50 px-1 py-0.5 rounded"
      onClick={copyVariable}
      title="Click to copy"
    >
      <div className="flex items-center gap-1.5">
        <code className="text-[10px] bg-muted px-1 py-0.5 rounded font-mono text-purple-600">
          {`{{${variable}}}`}
        </code>
        <span className="text-muted-foreground">{description}</span>
      </div>
      <div className="opacity-0 group-hover:opacity-100 transition-opacity">
        {copied ? (
          <Check className="h-3 w-3 text-green-500" />
        ) : (
          <Copy className="h-3 w-3 text-muted-foreground" />
        )}
      </div>
    </div>
  );
}

export default function WorkflowEdit() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [openTemplatePopover, setOpenTemplatePopover] = useState<number | null>(null);
  // Track selected language per step (stepIndex -> language code)
  const [selectedLanguages, setSelectedLanguages] = useState<Record<number, WorkflowLanguageCode>>({});
  // Test email dialog state
  const [testEmailDialog, setTestEmailDialog] = useState<{ open: boolean; stepIndex: number; email: string; country: string }>({ 
    open: false, 
    stepIndex: -1, 
    email: '', 
    country: 'ro' 
  });
  
  // Activity log search
  const [activitySearch, setActivitySearch] = useState('');
  
  const [formData, setFormData] = useState<{
    name: string;
    description: string;
    segmentId: string;
    fromName: string;
    fromEmail: string;
    steps: WorkflowStep[];
  }>({
    name: '',
    description: '',
    segmentId: '',
    fromName: '',
    fromEmail: '',
    steps: [],
  });

  const { data: workflowResponse, isLoading } = useQuery({
    queryKey: ['/api/workflows', id],
    enabled: !!id,
  });

  const { data: segmentsResponse } = useQuery({
    queryKey: ['/api/segments'],
  });

  const { data: templatesResponse } = useQuery({
    queryKey: ['/api/sendgrid/templates'],
  });

  const { data: runsResponse } = useQuery({
    queryKey: ['/api/workflows', id, 'runs'],
    enabled: !!id,
  });

  const { data: messagesResponse } = useQuery({
    queryKey: ['/api/workflows', id, 'messages'],
    enabled: !!id,
  });

  const { data: activitySummaryResponse } = useQuery({
    queryKey: ['/api/workflows', id, 'activity-summary'],
    enabled: !!id,
  });

  const workflow: Workflow | null = (workflowResponse as any)?.data || null;
  const activitySummary = (activitySummaryResponse as any)?.data || null;
  const segments: any[] = (segmentsResponse as any)?.data || [];
  const templates: any[] = (templatesResponse as any)?.data || [];
  const runs: WorkflowRun[] = (runsResponse as any)?.data || [];
  const messages: WorkflowMessage[] = (messagesResponse as any)?.data || [];

  // Group messages by run for consolidated display
  const messagesByRun = messages.reduce((acc, msg) => {
    if (!acc[msg.workflowRunId]) acc[msg.workflowRunId] = [];
    acc[msg.workflowRunId].push(msg);
    return acc;
  }, {} as Record<string, WorkflowMessage[]>);

  // Show only entry items (one per user) - messages are shown within each entry
  const activityItems: ActivityItem[] = runs.map(run => ({ 
    type: 'entry' as const, 
    data: run, 
    timestamp: new Date(run.startedAt) 
  })).sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  // Get all steps for a run (current pending + future) using actual message data
  const getAllStepsForRun = (runId: string, currentStepIndex: number) => {
    const runMessages = messagesByRun[runId] || [];
    const allSteps: Array<{ stepIndex: number; name: string; scheduledFor: Date; status: string }> = [];
    
    // Add actual scheduled/pending/sent messages from this run
    runMessages.forEach(msg => {
      const stepDef = workflow?.steps[msg.stepIndex];
      allSteps.push({
        stepIndex: msg.stepIndex,
        name: stepDef?.name || `Step ${msg.stepIndex + 1}`,
        scheduledFor: new Date(msg.scheduledFor),
        status: msg.status
      });
    });
    
    // Add future steps that don't have messages yet (estimated based on last known step)
    if (workflow?.steps) {
      const existingStepIndices = new Set(allSteps.map(s => s.stepIndex));
      const lastStep = allSteps.length > 0 
        ? allSteps.reduce((latest, s) => s.stepIndex > latest.stepIndex ? s : latest, allSteps[0])
        : null;
      
      workflow.steps.forEach((step, idx) => {
        if (idx >= currentStepIndex && !existingStepIndices.has(idx)) {
          // Calculate delay from the last known scheduled step
          let baseDate = lastStep ? new Date(lastStep.scheduledFor) : new Date();
          let baseIdx = lastStep ? lastStep.stepIndex : currentStepIndex - 1;
          
          const delayHours = workflow.steps.slice(baseIdx + 1, idx + 1)
            .reduce((acc, s) => {
              const hours = s.delayUnit === 'weeks' ? s.delayAmount * 168 
                : s.delayUnit === 'days' ? s.delayAmount * 24 
                : s.delayAmount;
              return acc + hours;
            }, 0);
          
          const estimated = new Date(baseDate);
          estimated.setHours(estimated.getHours() + delayHours);
          allSteps.push({
            stepIndex: idx,
            name: step.name,
            scheduledFor: estimated,
            status: 'future'
          });
        }
      });
    }
    
    return allSteps.sort((a, b) => a.stepIndex - b.stepIndex);
  };

  useEffect(() => {
    if (workflow) {
      setFormData({
        name: workflow.name,
        description: workflow.description || '',
        segmentId: workflow.segmentId || '',
        fromName: workflow.fromName || '',
        fromEmail: workflow.fromEmail || '',
        steps: workflow.steps,
      });
    }
  }, [workflow]);

  const updateMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiRequest(`/api/workflows/${id}`, 'PUT', data);
    },
    onSuccess: () => {
      toast({ title: "Workflow saved" });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows'] });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async (status: string) => {
      return apiRequest(`/api/workflows/${id}/status`, 'PATCH', { status });
    },
    onSuccess: () => {
      toast({ title: "Status updated" });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows'] });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const processNowMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/workflows/${id}/process-now`, 'POST', {});
    },
    onSuccess: (data: any) => {
      const result = data?.data;
      toast({ 
        title: "Processing complete", 
        description: result?.message || `Processed ${result?.processed || 0} entries`
      });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id] });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id, 'runs'] });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id, 'messages'] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const completeAllMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/workflows/${id}/complete-all`, 'POST', {});
    },
    onSuccess: (data: any) => {
      const result = data?.data;
      toast({ 
        title: "Completed", 
        description: result?.message || `Completed all active runs`
      });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id] });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id, 'runs'] });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id, 'messages'] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const restartMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/workflows/${id}/restart`, 'POST', {});
    },
    onSuccess: (data: any) => {
      const result = data?.data;
      toast({ 
        title: "Workflow Restarted", 
        description: result?.message || `Workflow has been restarted`
      });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id] });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id, 'runs'] });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows', id, 'messages'] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const testEmailMutation = useMutation({
    mutationFn: async ({ stepIndex, testEmail, testCountry }: { stepIndex: number; testEmail: string; testCountry: string }) => {
      return apiRequest(`/api/workflows/${id}/steps/${stepIndex}/test`, 'POST', { testEmail, testCountry });
    },
    onSuccess: (data: any, variables) => {
      const result = data?.data;
      toast({ 
        title: "Test Email Sent", 
        description: result?.message || `Test email sent successfully`
      });
      const emails = variables.testEmail.split(',').map(e => e.trim()).filter(e => e.length > 0);
      if (emails.length > 0) {
        saveTestEmailChunk(emails);
      }
      setTestEmailDialog({ open: false, stepIndex: -1, email: '', country: 'ro' });
    },
    onError: (error: any) => {
      toast({ title: "Failed to send test email", description: error.message, variant: "destructive" });
    },
  });

  const handleSave = () => {
    if (!formData.name.trim()) {
      toast({ title: "Error", description: "Please enter a workflow name", variant: "destructive" });
      return;
    }

    if (!formData.segmentId) {
      toast({ title: "Error", description: "Please select a segment", variant: "destructive" });
      return;
    }

    const hasInvalidSteps = formData.steps.some(step => !step.sendgridTemplateId);
    if (hasInvalidSteps) {
      toast({ 
        title: "Warning", 
        description: "Some steps don't have a SendGrid template selected", 
        variant: "destructive" 
      });
    }

    updateMutation.mutate({
      name: formData.name,
      description: formData.description,
      segmentId: formData.segmentId,
      fromName: formData.fromName || undefined,
      fromEmail: formData.fromEmail || undefined,
      steps: formData.steps,
    });
  };

  const handleStatusToggle = () => {
    if (!workflow) return;
    
    if (workflow.status === 'active') {
      updateStatusMutation.mutate('paused');
    } else if (workflow.status === 'paused' || workflow.status === 'draft') {
      if (!formData.segmentId) {
        toast({ 
          title: "Cannot activate", 
          description: "Please select a segment first", 
          variant: "destructive" 
        });
        return;
      }
      if (formData.steps.length === 0 || !formData.steps[0].sendgridTemplateId) {
        toast({ 
          title: "Cannot activate", 
          description: "Please add at least one step with a SendGrid template", 
          variant: "destructive" 
        });
        return;
      }
      updateStatusMutation.mutate('active');
    }
  };

  const addStep = () => {
    const newStep: WorkflowStep = {
      order: formData.steps.length,
      name: `Step ${formData.steps.length + 1}`,
      delayAmount: 1,
      delayUnit: 'days',
      sendgridTemplateId: '',
    };
    setFormData({ ...formData, steps: [...formData.steps, newStep] });
  };

  const updateStep = (index: number, updates: Partial<WorkflowStep>) => {
    const newSteps = [...formData.steps];
    newSteps[index] = { ...newSteps[index], ...updates };
    setFormData({ ...formData, steps: newSteps });
  };

  const removeStep = (index: number) => {
    const newSteps = formData.steps.filter((_, i) => i !== index);
    newSteps.forEach((step, i) => step.order = i);
    setFormData({ ...formData, steps: newSteps });
  };

  const moveStep = (index: number, direction: 'up' | 'down') => {
    const newSteps = [...formData.steps];
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= newSteps.length) return;
    
    [newSteps[index], newSteps[newIndex]] = [newSteps[newIndex], newSteps[index]];
    newSteps.forEach((step, i) => step.order = i);
    setFormData({ ...formData, steps: newSteps });
  };

  // Get selected language for a step (default to 'default')
  const getSelectedLanguage = (stepIndex: number): WorkflowLanguageCode => {
    return selectedLanguages[stepIndex] || 'default';
  };

  // Set selected language for a step
  const setSelectedLanguage = (stepIndex: number, lang: WorkflowLanguageCode) => {
    setSelectedLanguages({ ...selectedLanguages, [stepIndex]: lang });
  };

  // Get content value based on selected language
  const getContentValue = (step: WorkflowStep, field: keyof LocalizedContent, selectedLang: WorkflowLanguageCode): string => {
    if (selectedLang === 'default') {
      // Return default content
      switch (field) {
        case 'title': return step.contentTitle || '';
        case 'message': return step.contentMessage || '';
        case 'ctaName': return step.contentCtaName || '';
        case 'ctaLink': return step.contentCtaLink || '';
        default: return '';
      }
    }
    // Return localized content or empty string
    return step.localizedContent?.[selectedLang]?.[field] || '';
  };

  // Update content value based on selected language
  const updateContentValue = (stepIndex: number, field: keyof LocalizedContent, value: string, selectedLang: WorkflowLanguageCode) => {
    const step = formData.steps[stepIndex];
    
    if (selectedLang === 'default') {
      // Update default content
      const fieldMap: Record<keyof LocalizedContent, keyof WorkflowStep> = {
        title: 'contentTitle',
        message: 'contentMessage',
        ctaName: 'contentCtaName',
        ctaLink: 'contentCtaLink',
      };
      updateStep(stepIndex, { [fieldMap[field]]: value });
    } else {
      // Update localized content
      const currentLocalized = step.localizedContent || {};
      const langContent = currentLocalized[selectedLang] || {};
      const updatedLocalized = {
        ...currentLocalized,
        [selectedLang]: {
          ...langContent,
          [field]: value,
        },
      };
      updateStep(stepIndex, { localizedContent: updatedLocalized });
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
      </div>
    );
  }

  if (!workflow) {
    return (
      <div className="px-4 sm:px-6 py-4 sm:py-6">
        <p>Workflow not found</p>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 py-4 sm:py-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/workflows')} data-testid="button-back">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold">{workflow.name}</h1>
              <Badge className={statusColors[workflow.status]}>
                {workflow.status}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Edit workflow configuration and steps
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" data-testid="button-workflow-actions">
                Actions
                <ChevronDown className="h-4 w-4 ml-2" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => processNowMutation.mutate()}
                disabled={processNowMutation.isPending || workflow.status !== 'active'}
                data-testid="menu-process-now"
              >
                {processNowMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Zap className="h-4 w-4 mr-2" />
                )}
                Process Now
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => completeAllMutation.mutate()}
                disabled={completeAllMutation.isPending}
                data-testid="menu-complete-all"
              >
                {completeAllMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Check className="h-4 w-4 mr-2" />
                )}
                Complete All
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleStatusToggle}
                disabled={updateStatusMutation.isPending}
                data-testid="menu-pause-activate"
              >
                {workflow.status === 'active' ? (
                  <>
                    <Pause className="h-4 w-4 mr-2" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 mr-2" />
                    Activate
                  </>
                )}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => restartMutation.mutate()}
                disabled={restartMutation.isPending}
                data-testid="menu-restart-workflow"
              >
                {restartMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4 mr-2" />
                )}
                Restart Workflow
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button 
            onClick={handleSave} 
            disabled={updateMutation.isPending}
            className="bg-purple-600 hover:bg-purple-700"
            data-testid="button-save-workflow"
          >
            {updateMutation.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Save Changes
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="h-5 w-5" />
                Workflow Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  data-testid="input-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  data-testid="input-description"
                />
              </div>
              <div className="space-y-2">
                <Label>Target Segment <span className="text-red-500">*</span></Label>
                <p className="text-xs text-muted-foreground mb-2">
                  When users enter this segment, they will receive the message sequence below.
                </p>
                <Select
                  value={formData.segmentId || "__none__"}
                  onValueChange={(value) => setFormData({ ...formData, segmentId: value === "__none__" ? "" : value })}
                >
                  <SelectTrigger data-testid="select-segment">
                    <SelectValue placeholder="Select a segment..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" disabled>Select a segment...</SelectItem>
                    {segments.map((segment: any) => (
                      <SelectItem key={segment._id} value={segment._id}>
                        <div className="flex items-center justify-between w-full gap-2">
                          <span>{segment.name}</span>
                          <Badge variant="secondary" className="text-xs">
                            {(segment.userCount || 0).toLocaleString()} users
                          </Badge>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {formData.segmentId && (
                  <p className="text-xs text-muted-foreground">
                    {(() => {
                      const selectedSegment = segments.find((s: any) => s._id === formData.segmentId);
                      return selectedSegment 
                        ? `This workflow will trigger for users who enter this segment (${(selectedSegment.userCount || 0).toLocaleString()} current members)`
                        : '';
                    })()}
                  </p>
                )}
                {!formData.segmentId && (
                  <p className="text-xs text-red-500">
                    Please select a segment to define when this workflow triggers.
                  </p>
                )}
              </div>

              <Separator className="my-4" />
              
              <div className="space-y-4">
                <div>
                  <Label className="text-sm font-medium">Sender Settings</Label>
                  <p className="text-xs text-muted-foreground">
                    Configure the sender identity for all emails in this workflow. Leave blank to use defaults.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="fromName">Sender Name</Label>
                    <Input
                      id="fromName"
                      placeholder="e.g. Tom Tailor"
                      value={formData.fromName}
                      onChange={(e) => setFormData({ ...formData, fromName: e.target.value })}
                      data-testid="input-from-name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="fromEmail">Sender Email</Label>
                    <Input
                      id="fromEmail"
                      placeholder="e.g. no-reply@tom-tailor.store"
                      value={formData.fromEmail}
                      onChange={(e) => setFormData({ ...formData, fromEmail: e.target.value })}
                      data-testid="input-from-email"
                    />
                    <p className="text-xs text-muted-foreground">
                      Must be a verified sender in SendGrid
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5" />
                Message Steps
              </CardTitle>
              <Button onClick={addStep} size="sm" data-testid="button-add-step">
                <Plus className="h-4 w-4 mr-1" />
                Add Step
              </Button>
            </CardHeader>
            <CardContent>
              {formData.steps.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Mail className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>No steps yet. Add your first message step.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {formData.steps.map((step, index) => (
                    <Card key={index} className="border-2" data-testid={`step-card-${index}`}>
                      <CardContent className="p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex flex-col items-center gap-1 pt-1">
                            <GripVertical className="h-5 w-5 text-muted-foreground" />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() => moveStep(index, 'up')}
                              disabled={index === 0}
                            >
                              <ChevronUp className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() => moveStep(index, 'down')}
                              disabled={index === formData.steps.length - 1}
                            >
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                          </div>
                          <div className="flex-1 space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <Badge variant="outline" className="bg-purple-50">
                                  Step {index + 1}
                                </Badge>
                                <Input
                                  value={step.name}
                                  onChange={(e) => updateStep(index, { name: e.target.value })}
                                  className="w-48 h-8"
                                  placeholder="Step name"
                                  data-testid={`input-step-name-${index}`}
                                />
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                onClick={() => setTestEmailDialog({ open: true, stepIndex: index, email: '', country: 'ro' })}
                                disabled={!step.sendgridTemplateId}
                                data-testid={`button-test-step-${index}`}
                              >
                                <Send className="h-4 w-4 mr-1" />
                                Test
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                                onClick={() => removeStep(index)}
                                data-testid={`button-remove-step-${index}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                            
                            <div className="grid sm:grid-cols-3 gap-3">
                              <div className="space-y-1">
                                <Label className="text-xs">Delay After Trigger</Label>
                                <div className="flex gap-2">
                                  <Input
                                    type="number"
                                    min="0"
                                    value={step.delayAmount}
                                    onChange={(e) => updateStep(index, { delayAmount: parseInt(e.target.value) || 0 })}
                                    className="w-20"
                                    data-testid={`input-delay-amount-${index}`}
                                  />
                                  <Select
                                    value={step.delayUnit}
                                    onValueChange={(value: 'hours' | 'days' | 'weeks') => updateStep(index, { delayUnit: value })}
                                  >
                                    <SelectTrigger className="w-24" data-testid={`select-delay-unit-${index}`}>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="hours">Hours</SelectItem>
                                      <SelectItem value="days">Days</SelectItem>
                                      <SelectItem value="weeks">Weeks</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                {index === 0 && (
                                  <p className="text-[10px] text-muted-foreground mt-1">
                                    {step.delayAmount === 0 ? "Sends immediately on trigger" : `Sends ${step.delayAmount} ${step.delayUnit} after trigger`}
                                  </p>
                                )}
                              </div>
                              <div className="sm:col-span-2 space-y-1">
                                <Label className="text-xs">SendGrid Template</Label>
                                <Popover 
                                  open={openTemplatePopover === index} 
                                  onOpenChange={(open) => setOpenTemplatePopover(open ? index : null)}
                                >
                                  <PopoverTrigger asChild>
                                    <Button
                                      variant="outline"
                                      role="combobox"
                                      aria-expanded={openTemplatePopover === index}
                                      className="w-full justify-between font-normal"
                                      data-testid={`select-template-${index}`}
                                    >
                                      <span className={cn("truncate", !step.sendgridTemplateId && "text-muted-foreground")}>
                                        {step.sendgridTemplateId
                                          ? templates.find(t => t.id === step.sendgridTemplateId)?.name || step.sendgridTemplateName || "Unknown template"
                                          : "Search templates..."}
                                      </span>
                                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-[300px] p-0" align="start">
                                    <Command>
                                      <CommandInput placeholder="Search templates..." />
                                      <CommandList>
                                        <CommandEmpty>No template found.</CommandEmpty>
                                        <CommandGroup>
                                          {templates.map((template: any) => (
                                            <CommandItem
                                              key={template.id}
                                              value={template.name}
                                              onSelect={() => {
                                                updateStep(index, { 
                                                  sendgridTemplateId: template.id,
                                                  sendgridTemplateName: template.name 
                                                });
                                                setOpenTemplatePopover(null);
                                              }}
                                            >
                                              <Check
                                                className={cn(
                                                  "mr-2 h-4 w-4",
                                                  step.sendgridTemplateId === template.id ? "opacity-100" : "opacity-0"
                                                )}
                                              />
                                              <span className="truncate">{template.name}</span>
                                            </CommandItem>
                                          ))}
                                        </CommandGroup>
                                      </CommandList>
                                    </Command>
                                  </PopoverContent>
                                </Popover>
                              </div>
                            </div>

                            <Separator className="my-3" />
                            
                            <div className="space-y-3">
                              <Label className="text-xs font-medium flex items-center gap-2">
                                <Mail className="h-3 w-3" />
                                Message Content
                              </Label>
                              <p className="text-xs text-muted-foreground -mt-1">
                                These variables will be passed to SendGrid as template data. Content is selected based on user's country.
                              </p>
                              
                              {/* Language Tabs */}
                              <div className="flex flex-wrap gap-1 border rounded-md p-1 bg-muted/30">
                                {WORKFLOW_LANGUAGES.map((lang) => {
                                  const isSelected = getSelectedLanguage(index) === lang.code;
                                  const hasContent = lang.code === 'default' 
                                    ? !!(step.contentTitle || step.contentMessage)
                                    : !!(step.localizedContent?.[lang.code]?.title || step.localizedContent?.[lang.code]?.message);
                                  
                                  return (
                                    <button
                                      key={lang.code}
                                      type="button"
                                      onClick={() => setSelectedLanguage(index, lang.code)}
                                      className={cn(
                                        "px-2 py-1 text-xs rounded transition-colors flex items-center gap-1",
                                        isSelected 
                                          ? "bg-background shadow-sm font-medium" 
                                          : "hover:bg-background/50",
                                        hasContent && !isSelected && "text-green-600"
                                      )}
                                      data-testid={`btn-lang-${lang.code}-${index}`}
                                    >
                                      <span>{lang.flag}</span>
                                      <span>{lang.name}</span>
                                      {hasContent && !isSelected && <span className="text-[10px]">✓</span>}
                                    </button>
                                  );
                                })}
                              </div>
                              
                              {/* Content Fields for Selected Language */}
                              <div className="space-y-2">
                                <Label htmlFor={`content-title-${index}`} className="text-xs">
                                  Title <span className="text-muted-foreground">({"{{title}}"})</span>
                                  {getSelectedLanguage(index) !== 'default' && (
                                    <span className="ml-1 text-purple-600">
                                      ({WORKFLOW_LANGUAGES.find(l => l.code === getSelectedLanguage(index))?.name})
                                    </span>
                                  )}
                                </Label>
                                <Input
                                  id={`content-title-${index}`}
                                  value={getContentValue(step, 'title', getSelectedLanguage(index))}
                                  onChange={(e) => updateContentValue(index, 'title', e.target.value, getSelectedLanguage(index))}
                                  placeholder={getSelectedLanguage(index) === 'default' 
                                    ? "e.g., Welcome to our store!" 
                                    : `Title in ${WORKFLOW_LANGUAGES.find(l => l.code === getSelectedLanguage(index))?.name}...`}
                                  data-testid={`input-content-title-${index}`}
                                />
                              </div>
                              
                              <div className="space-y-2">
                                <Label htmlFor={`content-message-${index}`} className="text-xs">
                                  Message <span className="text-muted-foreground">({"{{message}}"}) - Rich Text</span>
                                  {getSelectedLanguage(index) !== 'default' && (
                                    <span className="ml-1 text-purple-600">
                                      ({WORKFLOW_LANGUAGES.find(l => l.code === getSelectedLanguage(index))?.name})
                                    </span>
                                  )}
                                </Label>
                                <RichTextEditor
                                  key={`${index}-${getSelectedLanguage(index)}`}
                                  value={getContentValue(step, 'message', getSelectedLanguage(index))}
                                  onChange={(value) => updateContentValue(index, 'message', value, getSelectedLanguage(index))}
                                  placeholder={getSelectedLanguage(index) === 'default'
                                    ? "Your message content here..."
                                    : `Message in ${WORKFLOW_LANGUAGES.find(l => l.code === getSelectedLanguage(index))?.name}...`}
                                  className="min-h-[120px]"
                                />
                              </div>
                              
                              <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-2">
                                  <Label htmlFor={`content-cta-name-${index}`} className="text-xs">
                                    CTA Button Text <span className="text-muted-foreground">({"{{cta_name}}"})</span>
                                  </Label>
                                  <Input
                                    id={`content-cta-name-${index}`}
                                    value={getContentValue(step, 'ctaName', getSelectedLanguage(index))}
                                    onChange={(e) => updateContentValue(index, 'ctaName', e.target.value, getSelectedLanguage(index))}
                                    placeholder="e.g., Shop Now"
                                    data-testid={`input-content-cta-name-${index}`}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label htmlFor={`content-cta-link-${index}`} className="text-xs">
                                    CTA Link <span className="text-muted-foreground">({"{{cta_link}}"})</span>
                                  </Label>
                                  <Input
                                    id={`content-cta-link-${index}`}
                                    value={getContentValue(step, 'ctaLink', getSelectedLanguage(index))}
                                    onChange={(e) => updateContentValue(index, 'ctaLink', e.target.value, getSelectedLanguage(index))}
                                    placeholder="https://..."
                                    data-testid={`input-content-cta-link-${index}`}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Statistics
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Runs</span>
                <span className="font-medium">{workflow.stats?.totalRuns || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Active Runs</span>
                <span className="font-medium">{workflow.stats?.activeRuns || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Completed</span>
                <span className="font-medium">{workflow.stats?.completedRuns || 0}</span>
              </div>
              <Separator />
              <div className="flex justify-between">
                <span className="text-muted-foreground">Messages Sent</span>
                <span className="font-medium text-green-600">{workflow.stats?.totalMessagesSent || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Messages Failed</span>
                <span className="font-medium text-red-600">{workflow.stats?.totalMessagesFailed || 0}</span>
              </div>
            </CardContent>
          </Card>

          {/* Variables Reference Panel - Collapsible */}
          <Collapsible defaultOpen={false}>
            <Card>
              <CollapsibleTrigger asChild>
                <CardHeader className="pb-2 cursor-pointer hover:bg-accent/50 transition-colors">
                  <CardTitle className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <Braces className="h-4 w-4" />
                      Available Variables
                    </div>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Click to expand - use {"{{variable}}"} syntax in messages
                  </p>
                </CardHeader>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="space-y-3 text-xs pt-0">
                  <div>
                    <div className="flex items-center gap-1 font-medium text-foreground mb-1">
                      <User className="h-3 w-3" />
                      User Data
                    </div>
                    <div className="space-y-1 ml-4">
                      <VariableRow variable="user.firstName" description="First name" />
                      <VariableRow variable="user.lastName" description="Last name" />
                      <VariableRow variable="user.email" description="Email address" />
                      <VariableRow variable="user.country" description="Country code (RO, SR, HR, SL, BG)" />
                      <VariableRow variable="user.currency" description="Currency (EUR, RON, RSD, etc.)" />
                    </div>
                  </div>
                  
                  <Separator />
                  
                  <div>
                    <div className="flex items-center gap-1 font-medium text-foreground mb-1">
                      <ShoppingCart className="h-3 w-3" />
                      Cart Data (Abandoned Cart)
                    </div>
                    <div className="space-y-1 ml-4">
                      <VariableRow variable="cart.productName" description="First product name" />
                      <VariableRow variable="cart.productNames" description="All product names (comma separated)" />
                      <VariableRow variable="cart.productPrice" description="First product price" />
                      <VariableRow variable="cart.productSku" description="First product SKU" />
                      <VariableRow variable="cart.productImage" description="First product image URL (CDN)" />
                      <VariableRow variable="cart.total" description="Cart total value" />
                      <VariableRow variable="cart.currency" description="Cart currency" />
                      <VariableRow variable="cart.itemCount" description="Number of items in cart" />
                      <VariableRow variable="cart.orderNumber" description="Order/cart reference number" />
                    </div>
                  </div>
                  
                  <Separator />
                  
                  <div>
                    <div className="flex items-center gap-1 font-medium text-foreground mb-1">
                      <Braces className="h-3 w-3" />
                      Conditionals
                    </div>
                    <div className="space-y-1 ml-4 text-muted-foreground">
                      <div className="flex gap-2">
                        <code className="bg-muted px-1 rounded text-[10px]">{"{{#if var}}...{{/if}}"}</code>
                        <span>Show content if variable exists</span>
                      </div>
                      <div className="flex gap-2">
                        <code className="bg-muted px-1 rounded text-[10px]">{"{{#if !var}}...{{/if}}"}</code>
                        <span>Show content if variable is empty</span>
                      </div>
                      <div className="flex gap-2">
                        <code className="bg-muted px-1 rounded text-[10px]">{"{{#if var}}...{{else}}...{{/if}}"}</code>
                        <span>If/else conditional</span>
                      </div>
                    </div>
                  </div>
                  
                  <Separator />
                  
                  <div className="text-[10px] text-muted-foreground bg-muted/50 p-2 rounded space-y-2">
                    <div className="font-medium text-foreground mb-1">Examples:</div>
                    <div><strong>Greeting:</strong> {"{{#if user.firstName}}Hi {{user.firstName}}{{else}}Hello{{/if}}"}</div>
                    <div><strong>Cart reminder:</strong> You left {"{{cart.productName}}"} in your cart!</div>
                    <div><strong>Show total:</strong> {"{{#if cart.total}}Total: {{cart.total}} {{cart.currency}}{{/if}}"}</div>
                    <div><strong>Product image:</strong> {'<img src="{{cart.productImage}}" alt="{{cart.productName}}" />'}</div>
                    <div><strong>Multiple items:</strong> {"{{#if cart.itemCount}}You have {{cart.itemCount}} items waiting{{/if}}"}</div>
                    <div><strong>Fallback name:</strong> {"{{#if !user.firstName}}Dear customer{{/if}}"}</div>
                  </div>
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Activity Log
                {activitySummary && (
                  <Badge variant="secondary" className="ml-2">
                    {activitySummary.processedUsers} processed
                  </Badge>
                )}
              </CardTitle>
              {activitySummary && (
                <div className="text-xs text-muted-foreground flex gap-3 mt-1">
                  <span>{activitySummary.activeRuns} active</span>
                  <span>{activitySummary.completedRuns} completed</span>
                  <span>{activitySummary.cancelledRuns} cancelled</span>
                </div>
              )}
            </CardHeader>
            <CardContent>
              <div className="mb-3">
                <Input
                  placeholder="Search by email..."
                  value={activitySearch}
                  onChange={(e) => setActivitySearch(e.target.value)}
                  className="h-8 text-sm"
                />
              </div>
              {activityItems.length === 0 ? (
                <div className="text-center py-6">
                  <Users className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
                  <p className="text-sm text-muted-foreground">
                    No activity yet
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Events will appear here when users enter and receive messages
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {activityItems
                    .filter(item => !activitySearch || item.data.userEmail?.toLowerCase().includes(activitySearch.toLowerCase()))
                    .slice(0, 50).map((item) => (
                    <div 
                      key={`entry-${item.data._id}`} 
                      className="p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                      data-testid={`activity-entry-${item.data._id}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <Users className="h-4 w-4 text-blue-500 shrink-0" />
                            <span className="font-medium text-sm">
                              {item.data.userEmail}
                            </span>
                            <Badge 
                              variant="outline" 
                              className={cn(
                                "text-xs shrink-0",
                                item.data.status === 'completed' && 'bg-green-50 text-green-700 border-green-200',
                                item.data.status === 'active' && 'bg-blue-50 text-blue-700 border-blue-200',
                                item.data.status === 'cancelled' && 'bg-red-50 text-red-700 border-red-200',
                                item.data.status === 'failed' && 'bg-red-50 text-red-700 border-red-200'
                              )}
                            >
                              {item.data.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            Entered workflow via segment
                          </p>
                          {getAllStepsForRun(item.data._id, (item.data as WorkflowRun).currentStepIndex || 0).length > 0 && (
                            <div className="mt-2 space-y-1.5 border-l-2 border-purple-200 pl-2">
                              {getAllStepsForRun(item.data._id, (item.data as WorkflowRun).currentStepIndex || 0).map((step, i) => (
                                <div key={i} className="flex items-center gap-2 text-[11px]">
                                  <Badge 
                                    variant="outline" 
                                    className={cn(
                                      "text-[9px] px-1.5 py-0 h-4 min-w-[52px] justify-center",
                                      step.status === 'sent' && 'bg-green-50 text-green-700 border-green-200',
                                      step.status === 'pending' && 'bg-yellow-50 text-yellow-700 border-yellow-200',
                                      step.status === 'failed' && 'bg-red-50 text-red-700 border-red-200',
                                      step.status === 'cancelled' && 'bg-gray-50 text-gray-500 border-gray-200',
                                      step.status === 'future' && 'bg-gray-50 text-gray-500 border-gray-200'
                                    )}
                                  >
                                    {step.status === 'future' ? 'planned' : step.status}
                                  </Badge>
                                  <span className="font-medium">{step.name}</span>
                                  <span className="text-muted-foreground">
                                    {step.scheduledFor.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                          {formatRelativeTime(item.timestamp)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={testEmailDialog.open} onOpenChange={(open) => !open && setTestEmailDialog({ ...testEmailDialog, open: false })}>
        <DialogContent className="sm:max-w-md" data-testid="dialog-test-email">
          <DialogHeader>
            <DialogTitle>Send Test Email</DialogTitle>
            <DialogDescription>
              Send a test email for step {testEmailDialog.stepIndex + 1} to verify the template and content.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <TestEmailChunkSelector
              value={testEmailDialog.email}
              onChange={(email) => setTestEmailDialog({ ...testEmailDialog, email })}
            />
            <div className="space-y-2">
              <Label htmlFor="test-language">Language</Label>
              <Select 
                value={testEmailDialog.country} 
                onValueChange={(value) => setTestEmailDialog({ ...testEmailDialog, country: value })}
              >
                <SelectTrigger data-testid="select-test-language">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WORKFLOW_LANGUAGES.filter(l => l.code !== 'default').map(lang => (
                    <SelectItem key={lang.code} value={lang.code}>
                      {lang.flag} {lang.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Select language to test localized content
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setTestEmailDialog({ open: false, stepIndex: -1, email: '', country: 'ro' })}
            >
              Cancel
            </Button>
            <Button
              onClick={() => testEmailMutation.mutate({ 
                stepIndex: testEmailDialog.stepIndex, 
                testEmail: testEmailDialog.email,
                testCountry: testEmailDialog.country
              })}
              disabled={!testEmailDialog.email || testEmailMutation.isPending}
              data-testid="button-send-test-email"
            >
              {testEmailMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Send Test
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
