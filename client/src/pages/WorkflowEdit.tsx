import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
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
  ShoppingCart,
  UserPlus,
  Calendar,
  GripVertical,
  Users,
  Check,
  ChevronsUpDown,
  Search
} from "lucide-react";
import { cn } from "@/lib/utils";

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
}

interface Workflow {
  _id: string;
  name: string;
  description?: string;
  trigger: {
    type: string;
    conditions?: any[];
  };
  segmentId?: string;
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
}

const triggerTypes = [
  { value: 'first_purchase', label: 'First Purchase', icon: ShoppingCart, description: 'When customer makes their first purchase' },
  { value: 'any_purchase', label: 'Any Purchase', icon: ShoppingCart, description: 'When customer makes any purchase' },
  { value: 'cart_abandoned', label: 'Cart Abandoned', icon: ShoppingCart, description: 'When customer abandons their cart' },
  { value: 'user_signup', label: 'User Signup', icon: UserPlus, description: 'When a new user signs up' },
  { value: 'birthday', label: 'Birthday', icon: Calendar, description: 'On customer birthday' },
];

const statusColors: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-700',
  active: 'bg-green-100 text-green-700',
  paused: 'bg-yellow-100 text-yellow-700',
  archived: 'bg-red-100 text-red-700',
};

export default function WorkflowEdit() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [openTemplatePopover, setOpenTemplatePopover] = useState<number | null>(null);
  
  const [formData, setFormData] = useState<{
    name: string;
    description: string;
    triggerType: string;
    segmentId: string;
    steps: WorkflowStep[];
  }>({
    name: '',
    description: '',
    triggerType: 'first_purchase',
    segmentId: '',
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

  const workflow: Workflow | null = (workflowResponse as any)?.data || null;
  const segments: any[] = (segmentsResponse as any)?.data || [];
  const templates: any[] = (templatesResponse as any)?.data || [];
  const runs: WorkflowRun[] = (runsResponse as any)?.data || [];

  useEffect(() => {
    if (workflow) {
      setFormData({
        name: workflow.name,
        description: workflow.description || '',
        triggerType: workflow.trigger.type,
        segmentId: workflow.segmentId || '',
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

  const handleSave = () => {
    if (!formData.name.trim()) {
      toast({ title: "Error", description: "Please enter a workflow name", variant: "destructive" });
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
      trigger: { type: formData.triggerType },
      segmentId: formData.segmentId || undefined,
      steps: formData.steps,
    });
  };

  const handleStatusToggle = () => {
    if (!workflow) return;
    
    if (workflow.status === 'active') {
      updateStatusMutation.mutate('paused');
    } else if (workflow.status === 'paused' || workflow.status === 'draft') {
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
    <div className="px-4 sm:px-6 py-4 sm:py-6 max-w-5xl mx-auto">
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
          <Button
            variant="outline"
            onClick={handleStatusToggle}
            disabled={updateStatusMutation.isPending}
            data-testid="button-toggle-status"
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
          </Button>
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
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Trigger</Label>
                  <Select
                    value={formData.triggerType}
                    onValueChange={(value) => setFormData({ ...formData, triggerType: value })}
                  >
                    <SelectTrigger data-testid="select-trigger">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {triggerTypes.map((trigger) => (
                        <SelectItem key={trigger.value} value={trigger.value}>
                          <div className="flex items-center gap-2">
                            <trigger.icon className="h-4 w-4" />
                            {trigger.label}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Target Segment (optional)</Label>
                  <Select
                    value={formData.segmentId || "__all__"}
                    onValueChange={(value) => setFormData({ ...formData, segmentId: value === "__all__" ? "" : value })}
                  >
                    <SelectTrigger data-testid="select-segment">
                      <SelectValue placeholder="All users" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all__">All users</SelectItem>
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
                          ? `This workflow will target ${(selectedSegment.userCount || 0).toLocaleString()} contacts`
                          : '';
                      })()}
                    </p>
                  )}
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

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Recent Runs
              </CardTitle>
            </CardHeader>
            <CardContent>
              {runs.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No runs yet
                </p>
              ) : (
                <div className="space-y-3 max-h-64 overflow-y-auto">
                  {runs.slice(0, 10).map((run) => (
                    <div key={run._id} className="flex items-center justify-between text-sm border-b pb-2">
                      <div className="truncate flex-1">
                        <p className="font-medium truncate">{run.userEmail}</p>
                        <p className="text-xs text-muted-foreground">
                          Step {run.currentStepIndex + 1} | {new Date(run.startedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Badge 
                        variant="outline" 
                        className={run.status === 'completed' ? 'bg-green-50' : run.status === 'active' ? 'bg-blue-50' : 'bg-gray-50'}
                      >
                        {run.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
