import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layers, Plus, Edit, Trash2, Download, Users, Calendar, Play } from "lucide-react";
import { Link, useLocation } from "wouter";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { deleteSegment, recalculateSegments, exportSegment } from "@/lib/api";
import type { Segment } from "@shared/schema";

export default function Segments() {
  const [deletingSegment, setDeletingSegment] = useState<string | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();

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
    setLocation(`/rules?edit=${segmentData}`);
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

  const segments: Segment[] = segmentsResponse?.data || [];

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
                            <span className="text-gray-600">{rule.value}</span>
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
                      >
                        <Edit className="h-3 w-3 mr-1" />
                        Edit
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => handleExport(segment, 'csv')}
                        className="border-blue-500 text-blue-600 hover:bg-blue-50"
                      >
                        <Download className="h-3 w-3" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" size="sm" className="border-red-500 text-red-600 hover:bg-red-50">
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
      </div>
    </div>
  );
}
