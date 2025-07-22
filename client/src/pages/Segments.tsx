import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layers, Plus, Edit, Trash2, Download, Users, Calendar, Play } from "lucide-react";
import { Link } from "wouter";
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

  const { data: segmentsResponse, isLoading } = useQuery({
    queryKey: ["/api/segments"],
  });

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
    <div className="flex-1 overflow-y-auto">
      <Header 
        title="Segments" 
        description="View and manage customer segments with advanced targeting" 
      />

      <main className="p-6">
        {/* Header Actions */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-4">
            <Button
              onClick={() => recalculateMutation.mutate()}
              disabled={recalculateMutation.isPending}
              variant="outline"
            >
              <Play className="h-4 w-4 mr-2" />
              {recalculateMutation.isPending ? "Recalculating..." : "Recalculate All"}
            </Button>
          </div>
          <Link href="/rules">
            <Button>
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
          <Card>
            <CardContent className="p-8 text-center">
              <Layers className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No segments found</h3>
              <p className="text-gray-500 mb-4">
                Create your first segment using the Rule Engine
              </p>
              <Link href="/rules">
                <Button>
                  <Plus className="h-4 w-4 mr-2" />
                  Create First Segment
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {segments.map((segment) => (
              <Card key={segment._id} className="material-shadow-1 hover:material-shadow-2 transition-shadow">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg truncate">{segment.name}</CardTitle>
                    <Badge variant={segment.isActive ? "default" : "secondary"}>
                      {segment.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  {segment.description && (
                    <p className="text-sm text-gray-600 line-clamp-2">{segment.description}</p>
                  )}
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {/* Stats */}
                    <div className="grid grid-cols-2 gap-4">
                      <div className="text-center p-3 bg-gray-50 rounded-lg">
                        <div className="flex items-center justify-center mb-1">
                          <Users className="h-4 w-4 text-blue-600 mr-1" />
                        </div>
                        <p className="text-2xl font-bold text-gray-900">{segment.userCount}</p>
                        <p className="text-xs text-gray-600">Users</p>
                      </div>
                      <div className="text-center p-3 bg-gray-50 rounded-lg">
                        <div className="flex items-center justify-center mb-1">
                          <Calendar className="h-4 w-4 text-green-600 mr-1" />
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
                          <div key={index} className="text-xs bg-gray-50 p-2 rounded">
                            {index > 0 && (
                              <span className="text-blue-600 font-medium mr-1">
                                {rule.logicalOperator || "AND"}
                              </span>
                            )}
                            <span className="font-medium">{rule.field}</span>
                            <span className="mx-1">{rule.operator}</span>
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
                      <Button variant="outline" size="sm" className="flex-1">
                        <Edit className="h-3 w-3 mr-1" />
                        Edit
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => handleExport(segment, 'csv')}
                      >
                        <Download className="h-3 w-3" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" size="sm">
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
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
