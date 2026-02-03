import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Cog, RefreshCw, CheckCircle, XCircle, AlertCircle, Clock, Eye, Play, Pause, StopCircle, Database, ChevronDown, Users, Mail, HardDrive, FileSpreadsheet, ShoppingCart } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { pauseSystemJob, resumeSystemJob, cancelSystemJob } from "@/lib/api";

interface SystemJob {
  _id: string;
  jobType: string;
  status: "pending" | "processing" | "completed" | "failed" | "paused" | "cancelled";
  triggeredBy: "scheduled" | "manual";
  startedAt?: string;
  completedAt?: string;
  progress: number;
  result?: {
    totalUsers?: number;
    sfUsers?: number;
    newsletterUsers?: number;
    executionTimeMs?: number;
    profilesEnriched?: number;
    duplicatesSkipped?: number;
    totalSegments?: number;
    recalculated?: number;
    failed?: number;
    segments?: Array<{
      name: string;
      userCount: number;
      executionTime: number;
    }>;
    // Newsletter order enrichment stats
    processed?: number;
    updated?: number;
    skipped?: number;
    errors?: number;
  };
  error?: string;
  createdAt: string;
  logs?: Array<{
    timestamp: string;
    level: "info" | "success" | "warning" | "error";
    message: string;
    metadata?: Record<string, any>;
  }>;
}

export default function SystemJobsTab() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedJob, setSelectedJob] = useState<SystemJob | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { toast } = useToast();

  const { data: jobsResponse, isLoading, refetch } = useQuery({
    queryKey: ["/api/jobs/system", statusFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (statusFilter !== "all") {
        params.append("status", statusFilter);
      }
      const response = await fetch(`/api/jobs/system?${params}`);
      return response.json();
    },
    refetchInterval: 5000,
  });

  const handleViewJob = async (job: SystemJob) => {
    setSelectedJob(job);
    setDialogOpen(true);
    
    try {
      const response = await fetch(`/api/jobs/system/${job._id}`);
      const data = await response.json();
      if (data.success) {
        setSelectedJob(data.data);
      }
    } catch (error) {
      console.error('Error fetching job details:', error);
    }
  };

  const handleTriggerJob = async (jobType: string, jobName: string) => {
    try {
      const response = await apiRequest("/api/jobs/system/trigger", "POST", {
        jobType
      });
      const data = await response.json();
      
      if (data.success) {
        toast({
          title: "Job Triggered",
          description: `${jobName} job has been started`,
        });
        refetch();
      } else {
        toast({
          title: "Failed to Trigger Job",
          description: data.error || "An error occurred",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Failed to Trigger Job",
        description: "An error occurred while triggering the job",
        variant: "destructive",
      });
    }
  };

  const handleCreateUserIndexes = async () => {
    try {
      toast({
        title: "Creating User Indexes",
        description: "Creating indexes for user collections...",
      });
      
      const response = await apiRequest("/api/jobs/system/indexes/create", "POST", {});
      const data = await response.json();
      
      if (data.success) {
        toast({
          title: "User Indexes Created",
          description: data.message || "Indexes have been created successfully",
        });
      } else {
        toast({
          title: "Failed to Create Indexes",
          description: data.error || "An error occurred",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Failed to Create Indexes",
        description: "An error occurred while creating indexes",
        variant: "destructive",
      });
    }
  };

  const handlePauseJob = async (jobId: string) => {
    try {
      const response = await pauseSystemJob(jobId);
      if (response.success) {
        toast({
          title: "Job Paused",
          description: "System job has been paused",
        });
        refetch();
        
        if (selectedJob?._id === jobId) {
          setSelectedJob(response.data.job);
        }
      } else {
        toast({
          title: "Pause Failed",
          description: response.error || "Failed to pause job",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Pause Failed",
        description: "An error occurred while pausing",
        variant: "destructive",
      });
    }
  };

  const handleResumeJob = async (jobId: string) => {
    try {
      const response = await resumeSystemJob(jobId);
      if (response.success) {
        toast({
          title: "Job Resumed",
          description: "System job has been resumed",
        });
        refetch();
        
        if (selectedJob?._id === jobId) {
          setSelectedJob(response.data.job);
        }
      } else {
        toast({
          title: "Resume Failed",
          description: response.error || "Failed to resume job",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Resume Failed",
        description: "An error occurred while resuming",
        variant: "destructive",
      });
    }
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      const response = await cancelSystemJob(jobId);
      if (response.success) {
        toast({
          title: "Job Cancelled",
          description: "System job has been cancelled",
        });
        refetch();
        
        if (selectedJob?._id === jobId) {
          setSelectedJob(response.data.job);
        }
      } else {
        toast({
          title: "Cancel Failed",
          description: response.error || "Failed to cancel job",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Cancel Failed",
        description: "An error occurred while cancelling",
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    if (!selectedJob?._id || !dialogOpen) return;

    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`/api/jobs/system/${selectedJob._id}`);
        const data = await response.json();
        if (data.success) {
          setSelectedJob(data.data);
        }
      } catch (error) {
        console.error('Error polling job status:', error);
      }
    }, 2000);

    return () => clearInterval(pollInterval);
  }, [selectedJob?._id, dialogOpen]);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle className="h-5 w-5 text-green-600" />;
      case "failed":
        return <XCircle className="h-5 w-5 text-red-600" />;
      case "processing":
        return <RefreshCw className="h-5 w-5 text-blue-600 animate-spin" />;
      default:
        return <Clock className="h-5 w-5 text-gray-600" />;
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      pending: "secondary",
      processing: "default",
      completed: "outline",
      failed: "destructive",
    };
    return <Badge variant={variants[status] || "secondary"}>{status}</Badge>;
  };

  const getJobTypeLabel = (jobType: string) => {
    switch (jobType) {
      case "segment_recalculation":
        return "Segment Recalculation";
      case "generate_users":
        return "Generate Users (Full)";
      case "generate_loyalty_users":
        return "Generate Loyalty Users";
      case "generate_newsletter_users":
        return "Generate Newsletter Users";
      case "generate_sitefinity_newsletter":
        return "Sitefinity Newsletter Contacts";
      case "rebuild_profile_cache":
        return "Rebuild Profile Cache";
      case "newsletter_order_enrichment":
        return "Newsletter Order Enrichment";
      default:
        return jobType;
    }
  };

  const formatDuration = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    
    if (hours > 0) {
      return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  };

  const jobs = jobsResponse?.data?.jobs || [];
  const filteredJobs = statusFilter === "all" 
    ? jobs 
    : jobs.filter((job: SystemJob) => job.status === statusFilter);

  return (
    <>
      <Card className="p-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">System Jobs</h2>
          <div className="flex gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="default" size="sm" data-testid="button-trigger-generate-dropdown">
                  <Database className="h-4 w-4 mr-2" />
                  Generate Users
                  <ChevronDown className="h-4 w-4 ml-2" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>User Generation</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem 
                  onClick={() => handleTriggerJob("generate_users", "Generate Users (Full)")}
                  data-testid="menu-generate-full"
                >
                  <Database className="h-4 w-4 mr-2" />
                  Full Generation (Both)
                </DropdownMenuItem>
                <DropdownMenuItem 
                  onClick={() => handleTriggerJob("generate_loyalty_users", "Generate Loyalty Users")}
                  data-testid="menu-generate-loyalty"
                >
                  <Users className="h-4 w-4 mr-2" />
                  Loyalty Users Only
                </DropdownMenuItem>
                <DropdownMenuItem 
                  onClick={() => handleTriggerJob("generate_newsletter_users", "Generate Newsletter Users")}
                  data-testid="menu-generate-newsletter"
                >
                  <Mail className="h-4 w-4 mr-2" />
                  Newsletter Users Only
                </DropdownMenuItem>
                <DropdownMenuItem 
                  onClick={() => handleTriggerJob("generate_sitefinity_newsletter", "Sitefinity Newsletter Contacts")}
                  data-testid="menu-generate-sitefinity-newsletter"
                >
                  <FileSpreadsheet className="h-4 w-4 mr-2" />
                  Sitefinity Newsletter Contacts
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Cache Management</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => handleTriggerJob("rebuild_profile_cache", "Rebuild Profile Cache")}
                  data-testid="menu-rebuild-cache"
                >
                  <HardDrive className="h-4 w-4 mr-2" />
                  Rebuild Profile Cache
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Data Enrichment</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => handleTriggerJob("newsletter_order_enrichment", "Newsletter Order Enrichment")}
                  data-testid="menu-newsletter-order-enrichment"
                >
                  <ShoppingCart className="h-4 w-4 mr-2" />
                  Newsletter Order Enrichment
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button onClick={() => handleTriggerJob("segment_recalculation", "Segment Recalculation")} variant="outline" size="sm" data-testid="button-trigger-segments">
              <RefreshCw className="h-4 w-4 mr-2" />
              Recalculate Segments
            </Button>
            <Button onClick={handleCreateUserIndexes} variant="outline" size="sm" data-testid="button-create-indexes">
              <Database className="h-4 w-4 mr-2" />
              Create Indexes
            </Button>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-40" data-testid="select-status-filter">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="processing">Processing</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={() => refetch()} variant="outline" size="sm" data-testid="button-refresh">
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Cog className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No system jobs found</p>
            <p className="text-sm mt-2">Trigger a job to get started</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredJobs.map((job: SystemJob) => (
              <Card key={job._id} className="p-4 hover:shadow-md transition-shadow" data-testid={`job-card-${job._id}`}>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      {getStatusIcon(job.status)}
                      <h3 className="font-semibold">{getJobTypeLabel(job.jobType)}</h3>
                      {getStatusBadge(job.status)}
                      <Badge variant="outline" className="capitalize">{job.triggeredBy}</Badge>
                    </div>
                    
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm text-muted-foreground mb-2">
                      <div>
                        <div className="font-medium text-foreground">
                          {new Date(job.createdAt).toLocaleString()}
                        </div>
                        <div>Triggered</div>
                      </div>
                      <div>
                        <div className="font-medium text-foreground">
                          {job.startedAt ? new Date(job.startedAt).toLocaleString() : "—"}
                        </div>
                        <div>Started</div>
                      </div>
                      <div>
                        <div className="font-medium text-foreground">
                          {job.completedAt ? new Date(job.completedAt).toLocaleString() : "—"}
                        </div>
                        <div>Completed</div>
                      </div>
                      {job.result?.totalUsers !== undefined && (
                        <div>
                          <div className="font-medium text-foreground">{job.result.totalUsers.toLocaleString()}</div>
                          <div>Total Users</div>
                        </div>
                      )}
                      {job.result?.executionTimeMs !== undefined && (
                        <div>
                          <div className="font-medium text-foreground">{formatDuration(job.result.executionTimeMs)}</div>
                          <div>Duration</div>
                        </div>
                      )}
                    </div>

                    {job.status === "processing" && (
                      <Progress value={job.progress || 0} className="mt-2" />
                    )}
                  </div>

                  <div className="flex gap-2 ml-4">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleViewJob(job)}
                      data-testid={`button-view-${job._id}`}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    
                    {job.status === "processing" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handlePauseJob(job._id!)}
                        data-testid={`button-pause-${job._id}`}
                      >
                        <Pause className="h-4 w-4" />
                      </Button>
                    )}
                    
                    {job.status === "paused" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleResumeJob(job._id!)}
                        data-testid={`button-resume-${job._id}`}
                      >
                        <Play className="h-4 w-4" />
                      </Button>
                    )}
                    
                    {(job.status === "pending" || job.status === "processing" || job.status === "paused") && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleCancelJob(job._id!)}
                        data-testid={`button-cancel-${job._id}`}
                      >
                        <StopCircle className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>System Job Details</DialogTitle>
            <DialogDescription>
              {selectedJob && getJobTypeLabel(selectedJob.jobType)} - {selectedJob?.status}
            </DialogDescription>
          </DialogHeader>

          {selectedJob && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Card className="p-4">
                  <div className="text-sm text-muted-foreground">Status</div>
                  <div className="flex items-center gap-2 mt-1">
                    {getStatusIcon(selectedJob.status)}
                    {getStatusBadge(selectedJob.status)}
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="text-sm text-muted-foreground">Progress</div>
                  <div className="text-2xl font-bold mt-1">{selectedJob.progress || 0}%</div>
                  <Progress value={selectedJob.progress || 0} className="mt-2" />
                </Card>
                <Card className="p-4">
                  <div className="text-sm text-muted-foreground">Triggered</div>
                  <div className="text-sm font-medium mt-1">{new Date(selectedJob.createdAt).toLocaleString()}</div>
                  <div className="text-xs text-muted-foreground capitalize">{selectedJob.triggeredBy}</div>
                </Card>
                <Card className="p-4">
                  <div className="text-sm text-muted-foreground">Started / Completed</div>
                  <div className="text-sm font-medium mt-1">
                    {selectedJob.startedAt ? new Date(selectedJob.startedAt).toLocaleString() : "—"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {selectedJob.completedAt ? new Date(selectedJob.completedAt).toLocaleString() : "In progress..."}
                  </div>
                </Card>
                {selectedJob.result?.totalUsers !== undefined && (
                  <>
                    <Card className="p-4">
                      <div className="text-sm text-muted-foreground">Total Users</div>
                      <div className="text-2xl font-bold mt-1">{selectedJob.result.totalUsers.toLocaleString()}</div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-sm text-muted-foreground">SF Users</div>
                      <div className="text-2xl font-bold text-blue-600 mt-1">
                        {selectedJob.result.sfUsers?.toLocaleString() || 0}
                      </div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-sm text-muted-foreground">Newsletter Users</div>
                      <div className="text-2xl font-bold text-purple-600 mt-1">
                        {selectedJob.result.newsletterUsers?.toLocaleString() || 0}
                      </div>
                    </Card>
                    {selectedJob.result.executionTimeMs !== undefined && (
                      <Card className="p-4">
                        <div className="text-sm text-muted-foreground">Execution Time</div>
                        <div className="text-2xl font-bold mt-1">
                          {formatDuration(selectedJob.result.executionTimeMs)}
                        </div>
                      </Card>
                    )}
                    {selectedJob.result.profilesEnriched !== undefined && (
                      <Card className="p-4">
                        <div className="text-sm text-muted-foreground">Profiles Enriched</div>
                        <div className="text-2xl font-bold mt-1">
                          {selectedJob.result.profilesEnriched.toLocaleString()}
                        </div>
                      </Card>
                    )}
                    {selectedJob.result.duplicatesSkipped !== undefined && (
                      <Card className="p-4">
                        <div className="text-sm text-muted-foreground">Duplicates Skipped</div>
                        <div className="text-2xl font-bold mt-1">
                          {selectedJob.result.duplicatesSkipped.toLocaleString()}
                        </div>
                      </Card>
                    )}
                  </>
                )}
                {/* Newsletter Order Enrichment Stats */}
                {selectedJob.result?.updated !== undefined && (
                  <>
                    <Card className="p-4">
                      <div className="text-sm text-muted-foreground">Users Enriched</div>
                      <div className="text-2xl font-bold text-green-600 mt-1">
                        {selectedJob.result.updated?.toLocaleString() || 0}
                      </div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-sm text-muted-foreground">Skipped (No Orders)</div>
                      <div className="text-2xl font-bold text-gray-600 mt-1">
                        {selectedJob.result.skipped?.toLocaleString() || 0}
                      </div>
                    </Card>
                    {selectedJob.result.errors !== undefined && selectedJob.result.errors > 0 && (
                      <Card className="p-4">
                        <div className="text-sm text-muted-foreground">Errors</div>
                        <div className="text-2xl font-bold text-red-600 mt-1">
                          {selectedJob.result.errors.toLocaleString()}
                        </div>
                      </Card>
                    )}
                    {selectedJob.result.executionTimeMs !== undefined && (
                      <Card className="p-4">
                        <div className="text-sm text-muted-foreground">Execution Time</div>
                        <div className="text-2xl font-bold mt-1">
                          {formatDuration(selectedJob.result.executionTimeMs)}
                        </div>
                      </Card>
                    )}
                  </>
                )}
              </div>

              {selectedJob.error && (
                <Card className="p-4 bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900">
                  <div className="text-sm font-medium text-red-900 dark:text-red-100">Error</div>
                  <div className="text-sm text-red-700 dark:text-red-300 mt-1">{selectedJob.error}</div>
                </Card>
              )}

              <div>
                <h3 className="font-semibold mb-2">Job Logs</h3>
                <ScrollArea className="h-64 border rounded-md p-4">
                  {(!selectedJob.logs || selectedJob.logs.length === 0) ? (
                    <div className="text-center text-muted-foreground py-8">No logs available</div>
                  ) : (
                    <div className="space-y-2 font-mono text-xs">
                      {selectedJob.logs.map((log, index) => (
                        <div
                          key={index}
                          className={`${
                            log.level === "error"
                              ? "text-red-600"
                              : log.level === "warning"
                              ? "text-yellow-600"
                              : log.level === "success"
                              ? "text-green-600"
                              : "text-foreground"
                          }`}
                        >
                          <span className="text-muted-foreground">
                            [{new Date(log.timestamp).toLocaleTimeString()}]
                          </span>{" "}
                          {log.message}
                          {log.metadata && (
                            <div className="ml-4 mt-1 text-muted-foreground">
                              {JSON.stringify(log.metadata, null, 2)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
