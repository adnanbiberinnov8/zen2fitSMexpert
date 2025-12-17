import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw, CheckCircle, XCircle, AlertCircle, Clock, Eye, Trash2, FileText, StopCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface CsvExportJob {
  _id: string;
  jobType: 'segment_csv' | 'users_csv';
  segmentId?: string;
  segmentName?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  totalUsers: number;
  processedUsers: number;
  progress: number;
  filePath?: string;
  fileName?: string;
  fileSize?: number;
  logs: Array<{
    timestamp: string;
    level: 'info' | 'success' | 'warning' | 'error';
    message: string;
  }>;
  error?: string;
  startedAt?: string;
  completedAt?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export default function CsvExportJobsTab() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedJob, setSelectedJob] = useState<CsvExportJob | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: jobsResponse, isLoading, refetch } = useQuery({
    queryKey: ["/api/csv-export/jobs", statusFilter],
    queryFn: async () => {
      const status = statusFilter === "all" ? "" : `status=${statusFilter}`;
      const response = await fetch(`/api/csv-export/jobs?${status}`);
      return response.json();
    },
    refetchInterval: 5000,
  });

  const deleteMutation = useMutation({
    mutationFn: async (jobId: string) => {
      return apiRequest(`/api/csv-export/jobs/${jobId}`, 'DELETE');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/csv-export/jobs"] });
      toast({
        title: "Job Deleted",
        description: "The export job has been deleted",
      });
    },
    onError: () => {
      toast({
        title: "Delete Failed",
        description: "Failed to delete the export job",
        variant: "destructive",
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (jobId: string) => {
      return apiRequest(`/api/csv-export/jobs/${jobId}/cancel`, 'POST');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/csv-export/jobs"] });
      toast({
        title: "Job Cancelled",
        description: "The export job has been cancelled",
      });
    },
    onError: () => {
      toast({
        title: "Cancel Failed",
        description: "Failed to cancel the export job",
        variant: "destructive",
      });
    },
  });

  const handleDownload = async (job: CsvExportJob) => {
    try {
      const response = await fetch(`/api/csv-export/jobs/${job._id}/download`);
      
      if (!response.ok) {
        const errorData = await response.json();
        toast({
          title: "Download Failed",
          description: errorData.error || "Failed to download file",
          variant: "destructive",
        });
        return;
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = job.fileName || 'export.csv';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast({
        title: "Download Started",
        description: "Your CSV file is downloading",
      });
    } catch (error) {
      toast({
        title: "Download Failed",
        description: "An error occurred while downloading",
        variant: "destructive",
      });
    }
  };

  const handleViewJob = async (job: CsvExportJob) => {
    try {
      const response = await fetch(`/api/csv-export/jobs/${job._id}`);
      const data = await response.json();
      if (data.success) {
        setSelectedJob(data.data);
        setDialogOpen(true);
      }
    } catch (error) {
      console.error('Error fetching job details:', error);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <Badge className="bg-green-500" data-testid="badge-completed"><CheckCircle className="h-3 w-3 mr-1" />Completed</Badge>;
      case 'failed':
        return <Badge variant="destructive" data-testid="badge-failed"><XCircle className="h-3 w-3 mr-1" />Failed</Badge>;
      case 'processing':
        return <Badge className="bg-blue-500" data-testid="badge-processing"><RefreshCw className="h-3 w-3 mr-1 animate-spin" />Processing</Badge>;
      case 'pending':
        return <Badge variant="secondary" data-testid="badge-pending"><Clock className="h-3 w-3 mr-1" />Pending</Badge>;
      case 'cancelled':
        return <Badge variant="outline" data-testid="badge-cancelled"><XCircle className="h-3 w-3 mr-1" />Cancelled</Badge>;
      default:
        return <Badge variant="outline" data-testid="badge-unknown">{status}</Badge>;
    }
  };

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return 'N/A';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleString();
  };

  const jobs = jobsResponse?.data?.jobs || [];

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="p-4">
            <Skeleton className="h-20 w-full" />
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40" data-testid="select-csv-status-filter">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="processing">Processing</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={() => refetch()} data-testid="button-refresh-csv-jobs">
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {jobs.length === 0 ? (
        <Card className="p-8 text-center">
          <FileText className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
          <h3 className="text-lg font-semibold mb-2">No CSV Export Jobs</h3>
          <p className="text-muted-foreground">
            Export a segment to CSV to see jobs here
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {jobs.map((job: CsvExportJob) => (
            <Card key={job._id} className="p-4" data-testid={`card-csv-job-${job._id}`}>
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="font-semibold">
                      {job.jobType === 'segment_csv' ? job.segmentName || 'Segment Export' : 'Users Export'}
                    </h3>
                    {getStatusBadge(job.status)}
                  </div>
                  <div className="text-sm text-muted-foreground space-y-1">
                    <p>Created: {formatDate(job.createdAt)}</p>
                    {job.status === 'completed' && (
                      <p>Users: {job.processedUsers.toLocaleString()} | Size: {formatFileSize(job.fileSize)}</p>
                    )}
                    {job.status === 'processing' && (
                      <div className="flex items-center gap-2 mt-2">
                        <Progress value={job.progress} className="w-48" />
                        <span className="text-xs">{job.progress}%</span>
                      </div>
                    )}
                    {job.error && (
                      <p className="text-red-500">{job.error}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {job.status === 'completed' && (
                    <Button 
                      onClick={() => handleDownload(job)}
                      size="sm"
                      data-testid={`button-download-csv-${job._id}`}
                    >
                      <Download className="h-4 w-4 mr-2" />
                      Download
                    </Button>
                  )}
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => handleViewJob(job)}
                    data-testid={`button-view-csv-job-${job._id}`}
                  >
                    <Eye className="h-4 w-4 mr-2" />
                    View
                  </Button>
                  {(job.status === 'pending' || job.status === 'processing') && (
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => cancelMutation.mutate(job._id)}
                      disabled={cancelMutation.isPending}
                      data-testid={`button-cancel-csv-job-${job._id}`}
                    >
                      <StopCircle className="h-4 w-4 mr-2" />
                      Cancel
                    </Button>
                  )}
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => deleteMutation.mutate(job._id)}
                    disabled={deleteMutation.isPending}
                    data-testid={`button-delete-csv-job-${job._id}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {selectedJob?.jobType === 'segment_csv' ? selectedJob?.segmentName : 'Users Export'} - Details
            </DialogTitle>
            <DialogDescription>
              View export job details and logs
            </DialogDescription>
          </DialogHeader>
          
          {selectedJob && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Status</p>
                  <div className="mt-1">{getStatusBadge(selectedJob.status)}</div>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Progress</p>
                  <div className="flex items-center gap-2 mt-1">
                    <Progress value={selectedJob.progress} className="w-32" />
                    <span>{selectedJob.progress}%</span>
                  </div>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Users Processed</p>
                  <p className="font-medium">{selectedJob.processedUsers.toLocaleString()} / {selectedJob.totalUsers.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">File Size</p>
                  <p className="font-medium">{formatFileSize(selectedJob.fileSize)}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Started At</p>
                  <p className="font-medium">{formatDate(selectedJob.startedAt)}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Completed At</p>
                  <p className="font-medium">{formatDate(selectedJob.completedAt)}</p>
                </div>
              </div>

              {selectedJob.status === 'completed' && (
                <Button onClick={() => handleDownload(selectedJob)} className="w-full" data-testid="button-download-modal">
                  <Download className="h-4 w-4 mr-2" />
                  Download CSV
                </Button>
              )}

              <div>
                <p className="text-sm font-medium mb-2">Logs</p>
                <ScrollArea className="h-48 border rounded-md p-2">
                  {selectedJob.logs.map((log, index) => (
                    <div 
                      key={index} 
                      className={`text-sm py-1 ${
                        log.level === 'error' ? 'text-red-500' :
                        log.level === 'warning' ? 'text-yellow-500' :
                        log.level === 'success' ? 'text-green-500' :
                        'text-muted-foreground'
                      }`}
                    >
                      <span className="text-xs opacity-60">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>{' '}
                      {log.message}
                    </div>
                  ))}
                </ScrollArea>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
