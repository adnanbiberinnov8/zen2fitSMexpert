import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layers, Plus, Edit, Trash2, Download, Users, Calendar, Play, Send, RefreshCw, CheckCircle, XCircle, AlertCircle } from "lucide-react";
import { Link } from "wouter";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { deleteSegment, recalculateSegments, recalculateSegment, exportSegment, startActiveCampaignExport, getActiveCampaignExportStatus, getActiveCampaignExportLogs, retryFailedActiveCampaignContacts } from "@/lib/api";
import type { Segment, ExportJob } from "@shared/schema";

export default function Segments() {
  const [deletingSegment, setDeletingSegment] = useState<string | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [currentExportJob, setCurrentExportJob] = useState<ExportJob | null>(null);
  const [exportLogs, setExportLogs] = useState<any[]>([]);
  const [retryTrigger, setRetryTrigger] = useState(0);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: segmentsResponse, isLoading } = useQuery({
    queryKey: ["/api/segments"],
  });

  const handleEditSegment = (segment: Segment) => {
    // Navigate to rule engine with segment data for editing
    const segmentData = encodeURIComponent(JSON.stringify({
      id: segment._id,
      name: segment.name,
      description: segment.description,
      rules: segment.rules,
      isActive: segment.isActive
    }));
    window.location.href = `/rules?edit=${segmentData}`;
  };

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSegment(id),
    onSuccess: (response, segmentId) => {
      if (response.success) {
        toast({
          title: "Segment Deleted",
          description: "Segment has been successfully deleted",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/segments"] });
      } else {
        toast({
          title: "Delete Failed",
          description: response.error || "Failed to delete segment",
          variant: "destructive",
        });
      }
      setDeletingSegment(null);
    },
    onError: () => {
      toast({
        title: "Delete Failed",
        description: "An error occurred while deleting the segment",
        variant: "destructive",
      });
      setDeletingSegment(null);
    },
  });

  const recalculateMutation = useMutation({
    mutationFn: recalculateSegments,
    onSuccess: (response) => {
      if (response.success) {
        toast({
          title: "Recalculation Complete",
          description: "All segments have been recalculated",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/segments"] });
      } else {
        toast({
          title: "Recalculation Failed",
          description: response.error || "Failed to recalculate segments",
          variant: "destructive",
        });
      }
    },
    onError: () => {
      toast({
        title: "Recalculation Failed",
        description: "An error occurred while recalculating segments",
        variant: "destructive",
      });
    },
  });

  const recalculateSingleMutation = useMutation({
    mutationFn: recalculateSegment,
    onSuccess: (response) => {
      if (response.success) {
        toast({
          title: "Recalculation Complete",
          description: `${response.data.segmentName} has been recalculated - ${response.data.userCount} users`,
        });
        queryClient.invalidateQueries({ queryKey: ["/api/segments"] });
      } else {
        toast({
          title: "Recalculation Failed",
          description: response.error || "Failed to recalculate segment",
          variant: "destructive",
        });
      }
    },
    onError: () => {
      toast({
        title: "Recalculation Failed",
        description: "An error occurred while recalculating segment",
        variant: "destructive",
      });
    },
  });

  const handleExport = async (segment: Segment, format: 'json' | 'csv') => {
    try {
      const response = await exportSegment(segment._id!, format);
      if (response.success) {
        toast({
          title: "Export Started",
          description: `${segment.name} export has been downloaded`,
        });
      } else {
        toast({
          title: "Export Failed",
          description: response.error || "Failed to export segment",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Export Failed",
        description: "An error occurred while exporting the segment",
        variant: "destructive",
      });
    }
  };

  const handleActiveCampaignExport = async (segment: Segment) => {
    try {
      console.log('Starting ActiveCampaign export for segment:', segment._id);
      const response = await startActiveCampaignExport(segment._id!);
      console.log('Export response:', response);
      
      if (response.success) {
        setCurrentExportJob(response.data.job);
        setExportDialogOpen(true);
        toast({
          title: "Export Started",
          description: `Exporting ${segment.name} to ActiveCampaign`,
        });
      } else {
        console.error('Export failed:', response.error);
        toast({
          title: "Export Failed",
          description: response.error || "Failed to start export",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Export error:', error);
      toast({
        title: "Export Failed",
        description: error instanceof Error ? error.message : "An error occurred while starting export",
        variant: "destructive",
      });
    }
  };

  const handleRetryFailed = async () => {
    if (!currentExportJob?._id) return;
    
    try {
      const response = await retryFailedActiveCampaignContacts(currentExportJob._id);
      if (response.success) {
        setCurrentExportJob(response.data.job);
        setExportLogs([]);
        setRetryTrigger(prev => prev + 1);
        toast({
          title: "Retry Started",
          description: "Retrying failed contacts",
        });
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

  // Poll for export status and logs
  useEffect(() => {
    if (!currentExportJob?._id || !exportDialogOpen) return;

    const pollInterval = setInterval(async () => {
      try {
        const [statusResponse, logsResponse] = await Promise.all([
          getActiveCampaignExportStatus(currentExportJob._id!),
          getActiveCampaignExportLogs(currentExportJob._id!)
        ]);

        if (statusResponse.success) {
          setCurrentExportJob(statusResponse.data.job);
        }

        if (logsResponse.success) {
          setExportLogs(logsResponse.data.logs);
        }

        // Stop polling if job is completed or failed
        if (statusResponse.data?.job?.status === 'completed' || 
            statusResponse.data?.job?.status === 'failed' ||
            statusResponse.data?.job?.status === 'partial') {
          clearInterval(pollInterval);
        }
      } catch (error) {
        console.error('Error polling export status:', error);
      }
    }, 2000);

    return () => clearInterval(pollInterval);
  }, [currentExportJob?._id, exportDialogOpen, retryTrigger]);

  const segments: Segment[] = (segmentsResponse as any)?.data || [];

  return (
    <div className="flex-1 overflow-y-auto dashboard-bg">
      <div className="p-6">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2 text-[#000000]">Segments</h1>
          <p className="text-[#707070cc]">View and manage customer segments with advanced targeting</p>
        </div>
        {/* Header Actions */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center space-x-4">
            <Button
              onClick={() => recalculateMutation.mutate()}
              disabled={recalculateMutation.isPending}
              variant="outline"
              className="border-green-500 text-green-600 hover:bg-green-50"
            >
              <Play className="h-4 w-4 mr-2" />
              {recalculateMutation.isPending ? "Recalculating..." : "Recalculate All"}
            </Button>
          </div>
          <Link href="/rules">
            <Button className="bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:from-purple-600 hover:to-pink-600">
              <Plus className="h-4 w-4 mr-2" />
              Create Segment
            </Button>
          </Link>
        </div>

        {/* Segments Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-64" />
            ))}
          </div>
        ) : segments.length === 0 ? (
          <div className="modern-card border border-gray-200 p-8 text-center">
            <Layers className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No segments found</h3>
            <p className="text-gray-500 mb-4">
              Create your first segment using the Rule Engine
            </p>
            <Link href="/rules">
              <Button className="bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:from-purple-600 hover:to-pink-600">
                <Plus className="h-4 w-4 mr-2" />
                Create First Segment
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {segments.map((segment) => (
              <div key={segment._id} className="modern-card border border-gray-200">
                <div className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-gray-800 truncate">{segment.name}</h3>
                    <Badge 
                      variant={segment.isActive ? "default" : "secondary"}
                      className={segment.isActive ? "bg-gradient-to-r from-green-500 to-emerald-500 text-white" : ""}
                    >
                      {segment.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  {segment.description && (
                    <p className="text-sm text-gray-600 line-clamp-2 mb-4">{segment.description}</p>
                  )}
                  <div className="space-y-4">
                    {/* Stats */}
                    <div className="grid grid-cols-2 gap-4">
                      <div className="text-center p-3 bg-gradient-to-r from-purple-50 to-pink-50 rounded-lg border border-purple-100">
                        <div className="flex items-center justify-center mb-1">
                          <Users className="h-4 w-4 text-blue-600 mr-1" />
                        </div>
                        <p className="text-2xl font-bold text-gray-900">{segment.userCount}</p>
                        <p className="text-xs text-gray-600">Users</p>
                      </div>
                      <div className="text-center p-3 bg-gradient-to-r from-blue-50 to-cyan-50 rounded-lg border border-blue-100">
                        <div className="flex items-center justify-center mb-1">
                          <Calendar className="h-4 w-4 text-blue-600 mr-1" />
                        </div>
                        <p className="text-sm font-medium text-gray-900">
                          {segment.lastCalculated 
                            ? new Date(segment.lastCalculated).toLocaleDateString()
                            : 'Never'
                          }
                        </p>
                        <p className="text-xs text-gray-600">Last Calc</p>
                      </div>
                    </div>

                    {/* Rules Preview */}
                    <div>
                      <p className="text-sm font-medium text-gray-700 mb-2">Rules ({segment.rules.length})</p>
                      <div className="space-y-1">
                        {segment.rules.slice(0, 2).map((rule, index) => (
                          <div key={index} className="text-xs bg-gradient-to-r from-gray-50 to-white p-2 rounded border border-gray-100">
                            {index > 0 && (
                              <span className="text-purple-600 font-medium mr-1">
                                {rule.logicalOperator || "AND"}
                              </span>
                            )}
                            <span className="font-medium">{rule.field}</span>
                            <span className="mx-1 text-gray-500">{rule.operator}</span>
                            <span className="text-gray-600">
                              {typeof rule.value === 'object' && rule.value !== null && 'from' in rule.value
                                ? `${rule.value.from} to ${rule.value.to}`
                                : String(rule.value)}
                            </span>
                          </div>
                        ))}
                        {segment.rules.length > 2 && (
                          <p className="text-xs text-gray-500">
                            +{segment.rules.length - 2} more rules
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center space-x-2">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        className="flex-1 border-purple-500 text-purple-600 hover:bg-purple-50"
                        onClick={() => handleEditSegment(segment)}
                        data-testid={`button-edit-segment-${segment._id}`}
                      >
                        <Edit className="h-3 w-3 mr-1" />
                        Edit
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => recalculateSingleMutation.mutate(segment._id!)}
                        className="border-orange-500 text-orange-600 hover:bg-orange-50"
                        title="Recalculate segment users"
                        disabled={recalculateSingleMutation.isPending}
                        data-testid={`button-recalculate-segment-${segment._id}`}
                      >
                        <RefreshCw className={`h-3 w-3 ${recalculateSingleMutation.isPending ? 'animate-spin' : ''}`} />
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => handleExport(segment, 'csv')}
                        className="border-blue-500 text-blue-600 hover:bg-blue-50"
                        data-testid={`button-export-csv-${segment._id}`}
                      >
                        <Download className="h-3 w-3" />
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => handleActiveCampaignExport(segment)}
                        className="border-green-500 text-green-600 hover:bg-green-50"
                        title="Export to ActiveCampaign"
                        data-testid={`button-export-activecampaign-${segment._id}`}
                      >
                        <Send className="h-3 w-3" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="border-red-500 text-red-600 hover:bg-red-50"
                            data-testid={`button-delete-segment-${segment._id}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete Segment</AlertDialogTitle>
                            <AlertDialogDescription>
                              Are you sure you want to delete "{segment.name}"? This action cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => deleteMutation.mutate(segment._id!)}
                              className="bg-red-600 hover:bg-red-700"
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ActiveCampaign Export Dialog */}
        <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Export to ActiveCampaign</DialogTitle>
              <DialogDescription>
                {currentExportJob?.segmentName} - {currentExportJob?.status}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6">
              {/* Progress Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">Progress</span>
                  <span className="text-gray-500">{currentExportJob?.progress || 0}%</span>
                </div>
                <Progress value={currentExportJob?.progress || 0} className="h-2" />
              </div>

              {/* Stats */}
              <div className="grid grid-cols-4 gap-4">
                <div className="text-center p-3 bg-gray-50 rounded-lg">
                  <p className="text-2xl font-bold text-gray-900">{currentExportJob?.totalContacts || 0}</p>
                  <p className="text-xs text-gray-600">Total</p>
                </div>
                <div className="text-center p-3 bg-blue-50 rounded-lg">
                  <p className="text-2xl font-bold text-blue-600">{currentExportJob?.processedContacts || 0}</p>
                  <p className="text-xs text-gray-600">Processed</p>
                </div>
                <div className="text-center p-3 bg-green-50 rounded-lg">
                  <p className="text-2xl font-bold text-green-600">{currentExportJob?.successfulContacts || 0}</p>
                  <p className="text-xs text-gray-600">Success</p>
                </div>
                <div className="text-center p-3 bg-red-50 rounded-lg">
                  <p className="text-2xl font-bold text-red-600">{currentExportJob?.failedContacts || 0}</p>
                  <p className="text-xs text-gray-600">Failed</p>
                </div>
              </div>

              {/* Status Badge */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  {currentExportJob?.status === 'processing' && (
                    <>
                      <RefreshCw className="h-4 w-4 text-blue-600 animate-spin" />
                      <Badge className="bg-blue-500">Processing</Badge>
                    </>
                  )}
                  {currentExportJob?.status === 'completed' && (
                    <>
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      <Badge className="bg-green-500">Completed</Badge>
                    </>
                  )}
                  {currentExportJob?.status === 'failed' && (
                    <>
                      <XCircle className="h-4 w-4 text-red-600" />
                      <Badge className="bg-red-500">Failed</Badge>
                    </>
                  )}
                  {currentExportJob?.status === 'partial' && (
                    <>
                      <AlertCircle className="h-4 w-4 text-yellow-600" />
                      <Badge className="bg-yellow-500">Partial Success</Badge>
                    </>
                  )}
                  {currentExportJob?.status === 'pending' && (
                    <Badge className="bg-gray-500">Pending</Badge>
                  )}
                </div>

                {/* Retry Button */}
                {(currentExportJob?.status === 'failed' || currentExportJob?.status === 'partial') && 
                 currentExportJob?.failedContacts > 0 && (
                  <Button
                    size="sm"
                    onClick={handleRetryFailed}
                    className="bg-orange-500 hover:bg-orange-600"
                    data-testid="button-retry-failed"
                  >
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Retry Failed ({currentExportJob.failedContacts})
                  </Button>
                )}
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
                          data-testid={`log-entry-${index}`}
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
                  onClick={() => setExportDialogOpen(false)}
                  data-testid="button-close-export-dialog"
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
