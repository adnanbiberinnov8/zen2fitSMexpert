import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layers, Plus, Edit, Trash2, Download, Users, Calendar, Play, RefreshCw, Search, X, Folder, FolderOpen, ChevronDown, ChevronRight, Settings2 } from "lucide-react";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { deleteSegment, recalculateSegments, recalculateSegment, exportSegment, startCsvExportJob } from "@/lib/api";
import type { Segment } from "@shared/schema";
import RuleEngine from "./RuleEngine";

export default function Segments() {
  const [deletingSegment, setDeletingSegment] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("segments");
  const [editSegmentData, setEditSegmentData] = useState<string | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: segmentsResponse, isLoading } = useQuery({
    queryKey: ["/api/segments"],
  });

  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set(["_root"]));

  const handleEditSegment = (segment: Segment) => {
    const segmentData = encodeURIComponent(JSON.stringify({
      id: segment.id,
      name: segment.name,
      description: segment.description,
      folder: segment.folder,
      refreshInterval: segment.refreshInterval || 'daily',
      rules: segment.rules,
      isActive: segment.isActive
    }));
    setEditSegmentData(segmentData);
    setActiveTab("rules");
  };

  const toggleFolder = (folderName: string) => {
    setExpandedFolders(prev => {
      const newSet = new Set(prev);
      if (newSet.has(folderName)) {
        newSet.delete(folderName);
      } else {
        newSet.add(folderName);
      }
      return newSet;
    });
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
      if (format === 'csv') {
        const response = await startCsvExportJob(segment.id!);
        if (response.success) {
          toast({
            title: "Export Job Started",
            description: `${segment.name} CSV export is processing. Check the Jobs page to download when complete.`,
          });
        } else {
          toast({
            title: "Export Failed",
            description: response.error || "Failed to start CSV export job",
            variant: "destructive",
          });
        }
      } else {
        const response = await exportSegment(segment.id!, format);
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
      }
    } catch (error) {
      toast({
        title: "Export Failed",
        description: "An error occurred while exporting the segment",
        variant: "destructive",
      });
    }
  };

  const segments: Segment[] = (segmentsResponse as any)?.data || [];

  // Filter and sort segments (newest first)
  const filteredSegments = segments
    .filter((segment) => {
      const matchesSearch = searchTerm === "" || 
        segment.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        segment.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        segment.folder?.toLowerCase().includes(searchTerm.toLowerCase());
      
      return matchesSearch;
    })
    .reverse(); // Show newest segments first

  // Group segments by folder
  const segmentsByFolder = useMemo(() => {
    const groups: Record<string, Segment[]> = { "_root": [] };
    
    filteredSegments.forEach(segment => {
      const folder = segment.folder || "_root";
      if (!groups[folder]) {
        groups[folder] = [];
      }
      groups[folder].push(segment);
    });
    
    // Sort folders alphabetically, but keep _root first
    const sortedFolders = Object.keys(groups).sort((a, b) => {
      if (a === "_root") return -1;
      if (b === "_root") return 1;
      return a.localeCompare(b);
    });
    
    return { groups, sortedFolders };
  }, [filteredSegments]);

  return (
    <div className="flex-1 overflow-y-auto dashboard-bg">
      <div className="p-6">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold mb-2 text-[#000000]">Segments</h1>
          <p className="text-[#707070cc]">View and manage customer segments with advanced targeting</p>
        </div>

        <Tabs value={activeTab} onValueChange={(v) => { setActiveTab(v); if (v === "rules" && activeTab !== "rules") setEditSegmentData(null); }} className="mb-6">
          <TabsList>
            <TabsTrigger value="segments"><Layers className="w-4 h-4 mr-1.5" />Segments</TabsTrigger>
            <TabsTrigger value="rules"><Settings2 className="w-4 h-4 mr-1.5" />Rule Engine</TabsTrigger>
          </TabsList>

          <TabsContent value="segments">

        {/* Search and Filters */}
        <div className="modern-card border border-gray-200 p-4 mb-6">
          <div className="flex items-center gap-4">
            {/* Search */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search segments by name or description..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
                data-testid="input-search-segments"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm("")}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  data-testid="button-clear-search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Action Buttons */}
            <Button
              onClick={() => recalculateMutation.mutate()}
              disabled={recalculateMutation.isPending}
              variant="outline"
              className="border-green-500 text-green-600 hover:bg-green-50"
              data-testid="button-recalculate-all"
            >
              <Play className="h-4 w-4 mr-2" />
              {recalculateMutation.isPending ? "Recalculating..." : "Recalculate All"}
            </Button>

            <Link href="/rules">
              <Button className="bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:from-purple-600 hover:to-pink-600" data-testid="button-create-segment">
                <Plus className="h-4 w-4 mr-2" />
                Create Segment
              </Button>
            </Link>
          </div>

          {/* Results count */}
          {searchTerm ? (
            <div className="mt-3 text-sm text-gray-600">
              Showing {filteredSegments.length} of {segments.length} segments
            </div>
          ) : null}
        </div>

        {/* Segments List */}
        {isLoading ? (
          <div className="space-y-3">
            {[...Array(10)].map((_, i) => (
              <Skeleton key={i} className="h-20" />
            ))}
          </div>
        ) : filteredSegments.length === 0 ? (
          <div className="modern-card border border-gray-200 p-8 text-center">
            <Layers className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              {searchTerm ? "No segments found" : "No segments yet"}
            </h3>
            <p className="text-gray-500 mb-4">
              {searchTerm 
                ? "Try adjusting your search criteria"
                : "Create your first segment using the Rule Engine"}
            </p>
            {!searchTerm && (
              <Link href="/rules">
                <Button className="bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:from-purple-600 hover:to-pink-600">
                  <Plus className="h-4 w-4 mr-2" />
                  Create First Segment
                </Button>
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Folder-based segment list */}
            {segmentsByFolder.sortedFolders.map((folderName) => {
              const folderSegments = segmentsByFolder.groups[folderName];
              if (!folderSegments || folderSegments.length === 0) return null;
              
              const isRoot = folderName === "_root";
              const isExpanded = expandedFolders.has(folderName);
              const totalUsers = folderSegments.reduce((sum, s) => sum + (s.userCount || 0), 0);
              
              return (
                <div key={folderName} className="space-y-2">
                  {/* Folder Header (only show for non-root folders) */}
                  {!isRoot && (
                    <button
                      onClick={() => toggleFolder(folderName)}
                      className="w-full modern-card border border-gray-200 hover:shadow-md transition-shadow bg-gradient-to-r from-amber-50 to-orange-50 p-3 flex items-center gap-3"
                      data-testid={`folder-${folderName}`}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-5 w-5 text-amber-600" />
                      ) : (
                        <ChevronRight className="h-5 w-5 text-amber-600" />
                      )}
                      {isExpanded ? (
                        <FolderOpen className="h-5 w-5 text-amber-600" />
                      ) : (
                        <Folder className="h-5 w-5 text-amber-600" />
                      )}
                      <span className="font-semibold text-gray-800">{folderName}</span>
                      <Badge variant="outline" className="ml-2">
                        {folderSegments.length} segment{folderSegments.length !== 1 ? 's' : ''}
                      </Badge>
                      <Badge variant="secondary" className="ml-1">
                        <Users className="h-3 w-3 mr-1" />
                        {totalUsers.toLocaleString()} users
                      </Badge>
                    </button>
                  )}

                  {/* Segments in folder (show if expanded or root) */}
                  {(isRoot || isExpanded) && (
                    <div className={`space-y-2 ${!isRoot ? 'ml-6' : ''}`}>
                      {/* Table Header */}
                      <div className="modern-card border border-gray-200 bg-gradient-to-r from-purple-50 to-pink-50">
                        <div className="grid grid-cols-12 gap-4 p-4 text-sm font-semibold text-gray-700">
                          <div className="col-span-2">Segment Name</div>
                          <div className="col-span-3">Conditions</div>
                          <div className="col-span-1 text-center">Users</div>
                          <div className="col-span-1 text-center">Refresh</div>
                          <div className="col-span-2 text-center">Last Calculated</div>
                          <div className="col-span-3 text-right">Actions</div>
                        </div>
                      </div>

                      {/* Table Rows */}
                      {folderSegments.map((segment, index) => (
                        <div 
                          key={segment.id}
                          className={`modern-card border border-gray-200 hover:shadow-md transition-shadow ${index % 2 === 1 ? 'bg-gray-50' : 'bg-white'}`}
                          data-testid={`segment-row-${segment.id}`}
                        >
                          <div className="grid grid-cols-12 gap-4 p-4 items-center">
                            {/* Name & Description */}
                            <div className="col-span-2">
                              <h3 className="font-semibold text-gray-800 mb-1" data-testid={`text-segment-name-${segment.id}`}>
                                {segment.name}
                              </h3>
                              {segment.description && (
                                <p className="text-xs text-gray-600 line-clamp-1" data-testid={`text-segment-description-${segment.id}`}>
                                  {segment.description}
                                </p>
                              )}
                            </div>

                            {/* Conditions */}
                            <div className="col-span-3">
                              <div className="space-y-1">
                                {segment.rules.map((rule, ruleIndex) => (
                                  <div key={ruleIndex} className="text-xs bg-gradient-to-r from-gray-50 to-white p-2 rounded border border-gray-100">
                                    {ruleIndex > 0 && (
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
                              </div>
                            </div>

                            {/* User Count */}
                            <div className="col-span-1 text-center">
                              <div className="flex items-center justify-center">
                                <Users className="h-4 w-4 text-blue-600 mr-1" />
                                <span className="font-bold text-gray-900" data-testid={`text-user-count-${segment.id}`}>
                                  {segment.userCount?.toLocaleString() || 0}
                                </span>
                              </div>
                            </div>

                            {/* Refresh Interval */}
                            <div className="col-span-1 text-center">
                              <Badge 
                                variant="outline" 
                                className={`text-xs ${
                                  segment.refreshInterval === '5min' 
                                    ? 'border-green-500 text-green-600 bg-green-50' 
                                    : segment.refreshInterval === '1hour' 
                                      ? 'border-blue-500 text-blue-600 bg-blue-50' 
                                      : 'border-gray-400 text-gray-600 bg-gray-50'
                                }`}
                                data-testid={`badge-refresh-${segment.id}`}
                              >
                                {segment.refreshInterval === '5min' ? '5 min' 
                                  : segment.refreshInterval === '1hour' ? '1 hour' 
                                  : 'Daily'}
                              </Badge>
                            </div>

                            {/* Last Calculated */}
                            <div className="col-span-2 text-center">
                              <div className="flex items-center justify-center text-sm text-gray-600">
                                <Calendar className="h-4 w-4 mr-1" />
                                <span data-testid={`text-last-calculated-${segment.id}`}>
                                  {segment.lastCalculated 
                                    ? new Date(segment.lastCalculated).toLocaleString()
                                    : 'Never'
                                  }
                                </span>
                              </div>
                            </div>

                            {/* Actions */}
                            <div className="col-span-3 flex items-center justify-end gap-1">
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="h-7 w-7 p-0 text-purple-600 hover:text-purple-700 hover:bg-purple-50"
                                onClick={() => handleEditSegment(segment)}
                                data-testid={`button-edit-segment-${segment.id}`}
                                title="Edit segment"
                              >
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button 
                                variant="ghost" 
                                size="sm"
                                onClick={() => recalculateSingleMutation.mutate(segment.id!)}
                                className="h-7 w-7 p-0 text-orange-600 hover:text-orange-700 hover:bg-orange-50"
                                title="Recalculate segment users"
                                disabled={recalculateSingleMutation.isPending}
                                data-testid={`button-recalculate-segment-${segment.id}`}
                              >
                                <RefreshCw className={`h-3.5 w-3.5 ${recalculateSingleMutation.isPending ? 'animate-spin' : ''}`} />
                              </Button>
                              <Button 
                                variant="ghost" 
                                size="sm"
                                onClick={() => handleExport(segment, 'csv')}
                                className="h-7 w-7 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                data-testid={`button-export-csv-${segment.id}`}
                                title="Export as CSV"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button 
                                    variant="ghost" 
                                    size="sm" 
                                    className="h-7 w-7 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                                    data-testid={`button-delete-segment-${segment.id}`}
                                    title="Delete segment"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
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
                                      onClick={() => deleteMutation.mutate(segment.id!)}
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
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

          </TabsContent>

          <TabsContent value="rules">
            <RuleEngine embedded editParam={editSegmentData} />
          </TabsContent>
        </Tabs>

      </div>
    </div>
  );
}
