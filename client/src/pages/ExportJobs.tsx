import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw, CheckCircle, XCircle, AlertCircle, Clock, Eye, StopCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getAllActiveCampaignJobs, getActiveCampaignExportStatus, getActiveCampaignExportLogs, retryFailedActiveCampaignContacts, cancelActiveCampaignJob } from "@/lib/api";
import type { ExportJob } from "@shared/schema";

export default function ExportJobs() {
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
    refetchInterval: 5000, // Auto-refresh every 5 seconds
  });

  const handleViewJob = async (job: ExportJob) => {
    setSelectedJob(job);
    setDialogOpen(true);
    
    // Fetch latest job status and logs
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

  const handleCancelJob = async (jobId: string) => {
    try {
      const response = await cancelActiveCampaignJob(jobId);
      if (response.success) {
        toast({
          title: "Job Cancelled",
          description: "Export job has been cancelled",
        });
        refetch();
        
        // If viewing this job in dialog, update it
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

  // Poll for selected job status and logs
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

        // Stop polling if job is completed, failed, partial, or cancelled
        if (statusResponse.data?.job?.status === 'completed' || 
            statusResponse.data?.job?.status === 'failed' ||
            statusResponse.data?.job?.status === 'partial' ||
            statusResponse.data?.job?.status === 'cancelled') {
          clearInterval(pollInterval);
        }
      } catch (error) {
        console.error('Error polling export status:', error);
      }
    }, 2000);

    return () => clearInterval(pollInterval);
  }, [selectedJob?._id, dialogOpen, retryTrigger]);

  const jobs: ExportJob[] = (jobsResponse as any)?.data?.jobs || [];

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'processing':
        return <Badge className="bg-blue-500"><RefreshCw className="h-3 w-3 mr-1 animate-spin" />Processing</Badge>;
      case 'completed':
        return <Badge className="bg-green-500"><CheckCircle className="h-3 w-3 mr-1" />Completed</Badge>;
      case 'failed':
        return <Badge className="bg-red-500"><XCircle className="h-3 w-3 mr-1" />Failed</Badge>;
      case 'partial':
        return <Badge className="bg-yellow-500"><AlertCircle className="h-3 w-3 mr-1" />Partial</Badge>;
      case 'pending':
        return <Badge className="bg-gray-500"><Clock className="h-3 w-3 mr-1" />Pending</Badge>;
      case 'cancelled':
        return <Badge className="bg-orange-500"><StopCircle className="h-3 w-3 mr-1" />Cancelled</Badge>;
      default:
        return <Badge className="bg-gray-400">{status}</Badge>;
    }
  };

  return (
    <div className="flex-1 overflow-y-auto dashboard-bg">
      <div className="p-6">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2 text-[#000000]">ActiveCampaign Export Jobs</h1>
          <p className="text-[#707070cc]">Monitor and manage all ActiveCampaign export operations</p>
        </div>

        {/* Filters */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-4">
            <label className="text-sm font-medium">Filter by Status:</label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-40" data-testid="select-status-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="processing">Processing</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="partial">Partial</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            onClick={() => refetch()}
            variant="outline"
            className="border-blue-500 text-blue-600 hover:bg-blue-50"
            data-testid="button-refresh-jobs"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>

        {/* Jobs Table */}
        {isLoading ? (
          <div className="space-y-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-20" />
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <Card className="p-8 text-center">
            <Download className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No export jobs found</h3>
            <p className="text-gray-500">
              Start an export from the Segments page to see jobs here
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {jobs.map((job) => (
              <Card key={job._id} className="p-6 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center space-x-4 mb-3">
                      <h3 className="text-lg font-semibold text-gray-900">{job.segmentName}</h3>
                      {getStatusBadge(job.status)}
                    </div>
                    
                    <div className="grid grid-cols-5 gap-4 mb-3">
                      <div>
                        <p className="text-xs text-gray-500">Total</p>
                        <p className="text-lg font-bold text-gray-900">{job.totalContacts}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Processed</p>
                        <p className="text-lg font-bold text-blue-600">{job.processedContacts}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Success</p>
                        <p className="text-lg font-bold text-green-600">{job.successfulContacts}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Failed</p>
                        <p className="text-lg font-bold text-red-600">{job.failedContacts}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Progress</p>
                        <p className="text-lg font-bold text-purple-600">{job.progress}%</p>
                      </div>
                    </div>

                    <Progress value={job.progress} className="h-2 mb-2" />

                    <div className="flex items-center space-x-4 text-xs text-gray-500">
                      <span>Created: {new Date(job.createdAt!).toLocaleString()}</span>
                      {job.completedAt && (
                        <span>Completed: {new Date(job.completedAt).toLocaleString()}</span>
                      )}
                    </div>
                  </div>

                  <div className="ml-6 flex items-center space-x-2">
                    {(job.status === 'pending' || job.status === 'processing') && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleCancelJob(job._id!)}
                        className="border-orange-500 text-orange-600 hover:bg-orange-50"
                        data-testid={`button-cancel-job-${job._id}`}
                      >
                        <StopCircle className="h-4 w-4 mr-2" />
                        Stop
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleViewJob(job)}
                      className="border-purple-500 text-purple-600 hover:bg-purple-50"
                      data-testid={`button-view-job-${job._id}`}
                    >
                      <Eye className="h-4 w-4 mr-2" />
                      View Details
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* Job Details Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Export Job Details</DialogTitle>
              <DialogDescription>
                {selectedJob?.segmentName} - {selectedJob?.status}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6">
              {/* Progress Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">Progress</span>
                  <span className="text-gray-500">{selectedJob?.progress || 0}%</span>
                </div>
                <Progress value={selectedJob?.progress || 0} className="h-2" />
              </div>

              {/* Stats */}
              <div className="grid grid-cols-4 gap-4">
                <div className="text-center p-3 bg-gray-50 rounded-lg">
                  <p className="text-2xl font-bold text-gray-900">{selectedJob?.totalContacts || 0}</p>
                  <p className="text-xs text-gray-600">Total</p>
                </div>
                <div className="text-center p-3 bg-blue-50 rounded-lg">
                  <p className="text-2xl font-bold text-blue-600">{selectedJob?.processedContacts || 0}</p>
                  <p className="text-xs text-gray-600">Processed</p>
                </div>
                <div className="text-center p-3 bg-green-50 rounded-lg">
                  <p className="text-2xl font-bold text-green-600">{selectedJob?.successfulContacts || 0}</p>
                  <p className="text-xs text-gray-600">Success</p>
                </div>
                <div className="text-center p-3 bg-red-50 rounded-lg">
                  <p className="text-2xl font-bold text-red-600">{selectedJob?.failedContacts || 0}</p>
                  <p className="text-xs text-gray-600">Failed</p>
                </div>
              </div>

              {/* Status Badge and Actions */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  {selectedJob && getStatusBadge(selectedJob.status)}
                </div>

                <div className="flex items-center space-x-2">
                  {(selectedJob?.status === 'pending' || selectedJob?.status === 'processing') && (
                    <Button
                      size="sm"
                      onClick={() => selectedJob._id && handleCancelJob(selectedJob._id)}
                      variant="outline"
                      className="border-orange-500 text-orange-600 hover:bg-orange-50"
                      data-testid="button-cancel-job-details"
                    >
                      <StopCircle className="h-3 w-3 mr-1" />
                      Stop Job
                    </Button>
                  )}
                  
                  {(selectedJob?.status === 'failed' || selectedJob?.status === 'partial') && 
                   selectedJob?.failedContacts > 0 && (
                    <Button
                      size="sm"
                      onClick={handleRetryFailed}
                      className="bg-orange-500 hover:bg-orange-600"
                      data-testid="button-retry-failed-details"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Retry Failed ({selectedJob.failedContacts})
                    </Button>
                  )}
                </div>
              </div>

              {/* Logs */}
              <div className="space-y-2">
                <h4 className="font-medium text-sm">Export Logs</h4>
                <ScrollArea className="h-64 border rounded-lg bg-gray-50 p-4">
                  <div className="space-y-1">
                    {exportLogs.length === 0 ? (
                      <p className="text-sm text-gray-500">No logs yet...</p>
                    ) : (
                      exportLogs.map((log, index) => (
                        <div 
                          key={index} 
                          className={`text-xs p-2 rounded ${
                            log.level === 'error' ? 'bg-red-50 text-red-700' :
                            log.level === 'warning' ? 'bg-yellow-50 text-yellow-700' :
                            log.level === 'success' ? 'bg-green-50 text-green-700' :
                            'bg-white text-gray-700'
                          }`}
                        >
                          <span className="font-mono text-gray-500">
                            {new Date(log.timestamp).toLocaleTimeString()}
                          </span>
                          {' - '}
                          <span>{log.message}</span>
                          {log.contactEmail && (
                            <span className="ml-2 text-gray-600">({log.contactEmail})</span>
                          )}
                          {log.error && (
                            <div className="mt-1 text-xs text-red-600">{log.error}</div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </ScrollArea>
              </div>

              {/* Close Button */}
              <div className="flex justify-end">
                <Button 
                  onClick={() => setDialogOpen(false)}
                  data-testid="button-close-job-details"
                >
                  Close
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
