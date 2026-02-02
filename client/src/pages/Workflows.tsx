import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { FeatureAgent } from "@/components/feature-agent";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { 
  Plus, 
  GitBranch, 
  Play, 
  Pause, 
  Trash2, 
  Edit, 
  Eye,
  Users,
  Mail,
  ChevronRight,
  Loader2,
  Target
} from "lucide-react";

interface WorkflowStep {
  _id: string;
  order: number;
  name: string;
  delayAmount: number;
  delayUnit: 'hours' | 'days' | 'weeks';
  sendgridTemplateId: string;
  sendgridTemplateName?: string;
}

interface Workflow {
  _id: string;
  name: string;
  description?: string;
  segmentId: string; // Required - workflows are segment-based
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

const statusColors: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-700',
  active: 'bg-green-100 text-green-700',
  paused: 'bg-yellow-100 text-yellow-700',
  archived: 'bg-red-100 text-red-700',
};

function formatDelay(amount: number, unit: string) {
  if (amount === 1) {
    return `${amount} ${unit.slice(0, -1)}`;
  }
  return `${amount} ${unit}`;
}

export default function Workflows() {
  const { toast } = useToast();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newWorkflow, setNewWorkflow] = useState({
    name: '',
    description: '',
    segmentId: '',
  });

  const { data: workflowsResponse, isLoading } = useQuery({
    queryKey: ['/api/workflows'],
  });

  const { data: segmentsResponse } = useQuery({
    queryKey: ['/api/segments'],
  });

  const workflows: Workflow[] = (workflowsResponse as any)?.data || [];
  const segments: any[] = (segmentsResponse as any)?.data || [];

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiRequest('/api/workflows', 'POST', data);
    },
    onSuccess: () => {
      toast({ title: "Workflow created", description: "Your workflow has been created as a draft" });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows'] });
      setCreateDialogOpen(false);
      setNewWorkflow({ name: '', description: '', segmentId: '' });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      return apiRequest(`/api/workflows/${id}/status`, 'PATCH', { status });
    },
    onSuccess: () => {
      toast({ title: "Status updated" });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows'] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(`/api/workflows/${id}`, 'DELETE');
    },
    onSuccess: () => {
      toast({ title: "Workflow deleted" });
      queryClient.invalidateQueries({ queryKey: ['/api/workflows'] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const handleCreate = () => {
    if (!newWorkflow.name.trim()) {
      toast({ title: "Error", description: "Please enter a workflow name", variant: "destructive" });
      return;
    }

    if (!newWorkflow.segmentId) {
      toast({ title: "Error", description: "Please select a segment", variant: "destructive" });
      return;
    }

    createMutation.mutate({
      name: newWorkflow.name,
      description: newWorkflow.description,
      segmentId: newWorkflow.segmentId,
      steps: [],
    });
  };

  const getSegmentName = (segmentId: string) => {
    const segment = segments.find((s: any) => s._id === segmentId);
    return segment?.name || 'Unknown segment';
  };

  const handleStatusToggle = (workflow: Workflow) => {
    if (workflow.status === 'active') {
      updateStatusMutation.mutate({ id: workflow._id, status: 'paused' });
    } else if (workflow.status === 'paused' || workflow.status === 'draft') {
      if (!workflow.segmentId) {
        toast({ 
          title: "Cannot activate", 
          description: "Please select a segment first", 
          variant: "destructive" 
        });
        return;
      }
      if (workflow.steps.length === 0 || !workflow.steps[0].sendgridTemplateId) {
        toast({ 
          title: "Cannot activate", 
          description: "Please add at least one step with a SendGrid template", 
          variant: "destructive" 
        });
        return;
      }
      updateStatusMutation.mutate({ id: workflow._id, status: 'active' });
    }
  };

  return (
    <div className="px-4 sm:px-6 py-4 sm:py-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2 flex items-center gap-3">
            <GitBranch className="h-7 w-7 text-purple-600" />
            Workflows
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Automated message sequences triggered when users enter a segment
          </p>
        </div>
        <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button className="bg-purple-600 hover:bg-purple-700" data-testid="button-create-workflow">
              <Plus className="h-4 w-4 mr-2" />
              Create Workflow
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Create New Workflow</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="name">Workflow Name</Label>
                <Input
                  id="name"
                  placeholder="e.g., First Purchase Thank You"
                  value={newWorkflow.name}
                  onChange={(e) => setNewWorkflow({ ...newWorkflow, name: e.target.value })}
                  data-testid="input-workflow-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description (optional)</Label>
                <Textarea
                  id="description"
                  placeholder="Describe what this workflow does..."
                  value={newWorkflow.description}
                  onChange={(e) => setNewWorkflow({ ...newWorkflow, description: e.target.value })}
                  data-testid="input-workflow-description"
                />
              </div>
              <div className="space-y-2">
                <Label>Target Segment <span className="text-red-500">*</span></Label>
                <Select
                  value={newWorkflow.segmentId || "__none__"}
                  onValueChange={(value) => setNewWorkflow({ ...newWorkflow, segmentId: value === "__none__" ? "" : value })}
                >
                  <SelectTrigger data-testid="select-workflow-segment">
                    <SelectValue placeholder="Select a segment..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" disabled>Select a segment...</SelectItem>
                    {segments.map((segment: any) => (
                      <SelectItem key={segment._id} value={segment._id}>
                        <div className="flex items-center gap-2">
                          <Target className="h-4 w-4" />
                          {segment.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  When users enter this segment, they will receive the message sequence.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
                Cancel
              </Button>
              <Button 
                onClick={handleCreate} 
                disabled={createMutation.isPending}
                data-testid="button-confirm-create-workflow"
              >
                {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Create Workflow
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* AI Assistant */}
      <FeatureAgent
        feature="workflows"
        context={{ workflowCount: workflows.length }}
        onActionComplete={() => queryClient.invalidateQueries({ queryKey: ['/api/workflows'] })}
      />

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
        </div>
      ) : workflows.length === 0 ? (
        <Card className="text-center py-12">
          <CardContent>
            <GitBranch className="h-16 w-16 mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-semibold mb-2">No workflows yet</h3>
            <p className="text-muted-foreground mb-4">
              Create your first automated workflow to engage customers based on their actions
            </p>
            <Button onClick={() => setCreateDialogOpen(true)} className="bg-purple-600 hover:bg-purple-700">
              <Plus className="h-4 w-4 mr-2" />
              Create Your First Workflow
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {workflows.map((workflow) => {
            return (
              <Card key={workflow._id} className="hover:shadow-md transition-shadow" data-testid={`card-workflow-${workflow._id}`}>
                <CardContent className="p-4 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="flex items-start gap-4 flex-1">
                      <div className="w-12 h-12 rounded-lg bg-purple-100 flex items-center justify-center flex-shrink-0">
                        <Target className="h-6 w-6 text-purple-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="font-semibold text-lg truncate">{workflow.name}</h3>
                          <Badge className={statusColors[workflow.status]}>
                            {workflow.status}
                          </Badge>
                        </div>
                        {workflow.description && (
                          <p className="text-sm text-muted-foreground mb-2 line-clamp-1">
                            {workflow.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Target className="h-3.5 w-3.5" />
                            Segment: {workflow.segmentId ? getSegmentName(workflow.segmentId) : 'Not set'}
                          </span>
                          <span className="flex items-center gap-1">
                            <Mail className="h-3.5 w-3.5" />
                            {workflow.steps.length} step{workflow.steps.length !== 1 ? 's' : ''}
                          </span>
                          <span className="flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" />
                            {workflow.stats?.totalRuns || 0} runs
                          </span>
                        </div>
                        {workflow.steps.length > 0 && (
                          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                            {workflow.steps.slice(0, 3).map((step, idx) => (
                              <span key={step._id} className="flex items-center gap-1">
                                {idx > 0 && <ChevronRight className="h-3 w-3" />}
                                <span className="bg-gray-100 px-2 py-0.5 rounded">
                                  {formatDelay(step.delayAmount, step.delayUnit)}
                                </span>
                              </span>
                            ))}
                            {workflow.steps.length > 3 && (
                              <span>+{workflow.steps.length - 3} more</span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:flex-shrink-0">
                      <Link href={`/workflows/${workflow._id}`}>
                        <Button variant="outline" size="sm" data-testid={`button-view-workflow-${workflow._id}`}>
                          <Eye className="h-4 w-4 mr-1" />
                          View
                        </Button>
                      </Link>
                      <Link href={`/workflows/${workflow._id}/edit`}>
                        <Button variant="outline" size="sm" data-testid={`button-edit-workflow-${workflow._id}`}>
                          <Edit className="h-4 w-4 mr-1" />
                          Edit
                        </Button>
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleStatusToggle(workflow)}
                        disabled={updateStatusMutation.isPending}
                        data-testid={`button-toggle-workflow-${workflow._id}`}
                      >
                        {workflow.status === 'active' ? (
                          <>
                            <Pause className="h-4 w-4 mr-1" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4 mr-1" />
                            Activate
                          </>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-600 hover:text-red-700 hover:bg-red-50"
                        onClick={() => {
                          if (confirm('Are you sure you want to delete this workflow?')) {
                            deleteMutation.mutate(workflow._id);
                          }
                        }}
                        disabled={deleteMutation.isPending}
                        data-testid={`button-delete-workflow-${workflow._id}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
