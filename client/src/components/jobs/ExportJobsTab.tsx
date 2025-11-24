import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw, CheckCircle, XCircle, AlertCircle, Clock, Eye, StopCircle, Pause, Play } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getAllActiveCampaignJobs, getActiveCampaignExportStatus, getActiveCampaignExportLogs, retryFailedActiveCampaignContacts, cancelActiveCampaignJob, pauseActiveCampaignJob, resumeActiveCampaignJob } from "@/lib/api";
import type { ExportJob } from "@shared/schema";

export default function ExportJobsTab() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedJob, setSelectedJob] = useState<ExportJob | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [exportLogs, setExportLogs] = useState<any[]>([]);
  const [retryTrigger, setRetryTrigger] = useState(0);
  const { toast } = useToast();

  const { data: jobsResponse, isLoading, refetch } = useQuery({
    queryKey: ["/api/export/activecampaign/jobs", statusFilter],
    queryFn: async () => {
      const status = statusFilter === "all" ? undefined : statusFilter;
      return getAllActiveCampaignJobs(50, 0, status);
    },
    refetchInterval: 5000,
  });

  const handleViewJob = async (job: ExportJob) => {
    setSelectedJob(job);
    setDialogOpen(true);
    
    try {
      const [statusResponse, logsResponse] = await Promise.all([
        getActiveCampaignExportStatus(job._id!),
        getActiveCampaignExportLogs(job._id!)
      ]);

      if (statusResponse.success) {
        setSelectedJob(statusResponse.data.job);
      }

      if (logsResponse.success) {
        setExportLogs(logsResponse.data.logs);
      }
    } catch (error) {
      console.error('Error fetching job details:', error);
    }
  };

  const handleRetryFailed = async () => {
    if (!selectedJob?._id) return;
    
    try {
      const response = await retryFailedActiveCampaignContacts(selectedJob._id);
      if (response.success) {
        setSelectedJob(response.data.job);
        setExportLogs([]);
        setRetryTrigger(prev => prev + 1);
        toast({
          title: "Retry Started",
          description: "Retrying failed contacts",
        });
        refetch();
      } else {
        toast({
          title: "Retry Failed",
          description: response.error || "Failed to retry contacts",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Retry Failed",
        description: "An error occurred while retrying",
        variant: "destructive",
      });
    }
  };

  const handleDownloadFailedContacts = async (jobId: string) => {
    try {
      const response = await fetch(`/api/export/activecampaign/jobs/${jobId}/failed-contacts`);
      
      if (!response.ok) {
        const errorData = await response.json();
        toast({
          title: "Download Failed",
          description: errorData.error || "Failed to download failed contacts",
          variant: "destructive",
        });
        return;
      }

      // Get the filename from the Content-Disposition header or use a default
      const contentDisposition = response.headers.get('Content-Disposition');
      const filenameMatch = contentDisposition?.match(/filename="?(.+)"?/);
      const filename = filenameMatch ? filenameMatch[1] : `failed-contacts-${jobId}.csv`;

      // Download the CSV file
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast({
        title: "Download Started",
        description: "Failed contacts CSV download started",
      });
    } catch (error) {
      toast({
        title: "Download Failed",
        description: "An error occurred while downloading",
        variant: "destructive",
      });
    }
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      const response = await cancelActiveCampaignJob(jobId);
      if (response.success) {
        toast({
          title: "Job Cancelled",
          description: "Export job has been cancelled",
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

  const handlePauseJob = async (jobId: string) => {
    try {
      const response = await pauseActiveCampaignJob(jobId);
      if (response.success) {
        toast({
          title: "Job Paused",
          description: "Export job has been paused",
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
      const response = await resumeActiveCampaignJob(jobId);
      if (response.success) {
        toast({
          title: "Job Resumed",
          description: "Export job has been resumed",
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

  useEffect(() => {
    if (!selectedJob?._id || !dialogOpen) return;

    const pollInterval = setInterval(async () => {
      try {
        const [statusResponse, logsResponse] = await Promise.all([
          getActiveCampaignExportStatus(selectedJob._id!),
          getActiveCampaignExportLogs(selectedJob._id!)
        ]);

        if (statusResponse.success) {
          setSelectedJob(statusResponse.data.job);
        }

        if (logsResponse.success) {
          setExportLogs(logsResponse.data.logs);
        }
      } catch (error) {
        console.error('Error polling job status:', error);
      }
    }, 2000);

    return () => clearInterval(pollInterval);
  }, [selectedJob?._id, dialogOpen, retryTrigger]);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle className="h-5 w-5 text-green-600" />;
      case "failed":
        return <XCircle className="h-5 w-5 text-red-600" />;
      case "partial":
        return <AlertCircle className="h-5 w-5 text-yellow-600" />;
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
      partial: "outline",
    };
    return <Badge variant={variants[status] || "secondary"}>{status}</Badge>;
  };

  const jobs = jobsResponse?.data?.jobs || [];
  const filteredJobs = statusFilter === "all" 
    ? jobs 
    : jobs.filter((job: ExportJob) => job.status === statusFilter);

  return (
    <>
      <Card className="p-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">ActiveCampaign Export Jobs</h2>
          <div className="flex gap-2">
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
                <SelectItem value="partial">Partial</SelectItem>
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
            <Download className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No export jobs found</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredJobs.map((job: ExportJob) => (
              <Card key={job._id} className="p-4 hover:shadow-md transition-shadow" data-testid={`job-card-${job._id}`}>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      {getStatusIcon(job.status)}
                      <h3 className="font-semibold">{job.segmentName}</h3>
                      {getStatusBadge(job.status)}
                    </div>
                    
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm text-muted-foreground mb-2">
                      <div>
                        <div className="font-medium text-foreground">{job.totalContacts}</div>
                        <div>Total Contacts</div>
                      </div>
                      <div>
                        <div className="font-medium text-green-600">{job.successfulContacts || 0}</div>
                        <div>Successful</div>
                      </div>
                      <div>
                        <div className="font-medium text-red-600">{job.failedContacts || 0}</div>
                        <div>Failed</div>
                      </div>
                      <div>
                        <div className="font-medium text-foreground">
                          {job.startedAt ? new Date(job.startedAt).toLocaleString() : "Not started"}
                        </div>
                        <div>Started At</div>
                      </div>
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
            <DialogTitle>Export Job Details</DialogTitle>
            <DialogDescription>
              {selectedJob?.segmentName} - {selectedJob?.status}
            </DialogDescription>
          </DialogHeader>

          {selectedJob && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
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
                  <div className="text-sm text-muted-foreground">Total Contacts</div>
                  <div className="text-2xl font-bold mt-1">{selectedJob.totalContacts}</div>
                </Card>
                <Card className="p-4">
                  <div className="text-sm text-muted-foreground">Successful</div>
                  <div className="text-2xl font-bold text-green-600 mt-1">
                    {selectedJob.successfulContacts || 0}
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="text-sm text-muted-foreground">Failed</div>
                  <div className="text-2xl font-bold text-red-600 mt-1">
                    {selectedJob.failedContacts || 0}
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="text-sm text-muted-foreground">Current Phase</div>
                  <div className="text-2xl font-bold mt-1 capitalize">
                    {selectedJob.currentPhase || "N/A"}
                  </div>
                </Card>
              </div>

              {selectedJob.failedContacts > 0 && selectedJob.status !== "processing" && (
                <div className="flex gap-2">
                  <Button onClick={handleRetryFailed} className="flex-1" data-testid="button-retry-failed">
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Retry Failed Contacts ({selectedJob.failedContacts})
                  </Button>
                  <Button 
                    onClick={() => handleDownloadFailedContacts(selectedJob._id!)} 
                    variant="outline" 
                    className="flex-1"
                    data-testid="button-download-failed"
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Download Failed Contacts
                  </Button>
                </div>
              )}

              <div>
                <h3 className="font-semibold mb-2">Job Logs</h3>
                <ScrollArea className="h-64 border rounded-md p-4">
                  {exportLogs.length === 0 ? (
                    <div className="text-center text-muted-foreground py-8">No logs available</div>
                  ) : (
                    <div className="space-y-2 font-mono text-xs">
                      {exportLogs.map((log, index) => (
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
