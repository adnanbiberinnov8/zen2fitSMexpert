import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Settings2, Save, Eye, Plus } from "lucide-react";
import { useLocation } from "wouter";
import Header from "@/components/Header";
import RuleBuilder from "@/components/RuleBuilder";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { previewSegment, createSegment, updateSegment } from "@/lib/api";
import type { SegmentRule, User } from "@shared/schema";

export default function RuleEngine() {
  const [rules, setRules] = useState<SegmentRule[]>([]);
  const [segmentName, setSegmentName] = useState("");
  const [segmentDescription, setSegmentDescription] = useState("");
  const [previewData, setPreviewData] = useState<{ users: User[]; count: number } | null>(null);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [location] = useLocation();

  // Parse URL parameters for edit mode
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const editData = urlParams.get('edit');
    
    if (editData) {
      try {
        const segmentData = JSON.parse(decodeURIComponent(editData));

        setIsEditMode(true);
        setEditingSegmentId(segmentData.id);
        setSegmentName(segmentData.name || '');
        setSegmentDescription(segmentData.description || '');
        setRules(segmentData.rules || []);
        toast({
          title: "Edit Mode",
          description: `Loading segment: ${segmentData.name}`,
        });
      } catch (error) {
        console.error('Failed to parse edit data:', error);
        toast({
          title: "Edit Error",
          description: "Failed to load segment data for editing",
          variant: "destructive",
        });
      }
    } else {
      // Reset to create mode if no edit data
      setIsEditMode(false);
      setEditingSegmentId(null);
      setSegmentName('');
      setSegmentDescription('');
      setRules([]);
    }
  }, [location, toast]);

  const previewMutation = useMutation({
    mutationFn: () => previewSegment(rules),
    onSuccess: (response) => {
      if (response.success) {
        setPreviewData(response.data);
        toast({
          title: "Preview Generated",
          description: `Found ${response.data.count} users matching the criteria`,
        });
      } else {
        toast({
          title: "Preview Failed",
          description: response.error || "Failed to generate preview",
          variant: "destructive",
        });
      }
    },
    onError: () => {
      toast({
        title: "Preview Failed",
        description: "An error occurred while generating the preview",
        variant: "destructive",
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: () => {
      if (isEditMode && editingSegmentId) {
        return updateSegment(editingSegmentId, {
          name: segmentName,
          description: segmentDescription,
          rules,
        });
      } else {
        return createSegment({
          name: segmentName,
          description: segmentDescription,
          rules,
        });
      }
    },
    onSuccess: (response) => {
      if (response.success) {
        toast({
          title: isEditMode ? "Segment Updated" : "Segment Created",
          description: `Segment "${segmentName}" ${isEditMode ? 'updated' : 'created'} successfully`,
        });
        // Reset form
        setRules([]);
        setSegmentName("");
        setSegmentDescription("");
        setPreviewData(null);
        setIsEditMode(false);
        setEditingSegmentId(null);
        // Invalidate segments cache
        queryClient.invalidateQueries({ queryKey: ["/api/segments"] });
        // Navigate back to segments page
        window.location.href = '/segments';
      } else {
        toast({
          title: isEditMode ? "Update Failed" : "Creation Failed",
          description: response.error || `Failed to ${isEditMode ? 'update' : 'create'} segment`,
          variant: "destructive",
        });
      }
    },
    onError: () => {
      toast({
        title: isEditMode ? "Update Failed" : "Creation Failed",
        description: `An error occurred while ${isEditMode ? 'updating' : 'creating'} the segment`,
        variant: "destructive",
      });
    },
  });

  const handlePreview = () => {
    if (rules.length === 0) {
      toast({
        title: "No Rules",
        description: "Please add at least one rule to preview the segment",
        variant: "destructive",
      });
      return;
    }
    previewMutation.mutate();
  };

  const handleSave = () => {
    if (!segmentName.trim()) {
      toast({
        title: "Missing Name",
        description: "Please enter a name for the segment",
        variant: "destructive",
      });
      return;
    }
    if (rules.length === 0) {
      toast({
        title: "No Rules",
        description: "Please add at least one rule to create the segment",
        variant: "destructive",
      });
      return;
    }
    createMutation.mutate();
  };

  return (
    <div className="flex-1 overflow-y-auto dashboard-bg">
      <div className="p-6">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2 text-[#000000]">
            {isEditMode ? 'Edit Segment' : 'Rule Engine'}
          </h1>
          <p className="text-[#707070cc]">
            {isEditMode 
              ? `Editing segment: ${segmentName || 'Untitled Segment'}`
              : 'Create and manage segment rules with advanced conditions'
            }
          </p>
        </div>
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Rule Builder */}
          <div className="lg:col-span-2 space-y-6">
            <div className="modern-card border border-gray-200">
              <div className="p-6">
                <h3 className="text-lg font-semibold text-gray-800 mb-6 flex items-center">
                  <div className="w-8 h-8 bg-gradient-to-br from-purple-500 to-pink-500 rounded-lg flex items-center justify-center mr-3">
                    <Settings2 className="h-4 w-4 text-white" />
                  </div>
                  Rule Builder
                </h3>
                <RuleBuilder
                  rules={rules}
                  onChange={setRules}
                  onPreview={handlePreview}
                  previewCount={previewData?.count}
                  isLoading={previewMutation.isPending}
                />
              </div>
            </div>

            {/* Preview Results */}
            {previewData && (
              <div className="modern-card border border-gray-200">
                <div className="p-6">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-lg font-semibold text-gray-800 flex items-center">
                      <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-lg flex items-center justify-center mr-3">
                        <Eye className="h-4 w-4 text-white" />
                      </div>
                      Preview Results
                    </h3>
                    <Badge 
                      variant="default" 
                      className="bg-gradient-to-r from-blue-500 to-cyan-500 text-white"
                    >
                      {previewData.count} users
                    </Badge>
                  </div>
                  {previewData.users.length === 0 ? (
                    <p className="text-gray-500 text-center py-8">
                      No users match the current criteria
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-sm text-gray-600 mb-4">
                        Showing first {Math.min(previewData.users.length, 100)} users:
                      </p>
                      {previewData.users.slice(0, 10).map((user) => (
                        <div key={user._id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="font-medium text-gray-900">
                              {user.firstName && user.lastName 
                                ? `${user.firstName} ${user.lastName}`
                                : user.username
                              }
                            </p>
                            <p className="text-sm text-gray-600">{user.email}</p>
                          </div>
                          <Badge variant="outline">{user.username}</Badge>
                        </div>
                      ))}
                      {previewData.users.length > 10 && (
                        <p className="text-sm text-gray-500 text-center pt-2">
                          ... and {previewData.users.length - 10} more users
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Segment Details */}
          <div className="space-y-6">
            <div className="modern-card border border-gray-200">
              <div className="p-6">
                <h3 className="text-lg font-semibold text-gray-800 mb-6 flex items-center">
                  <div className="w-8 h-8 bg-gradient-to-br from-green-500 to-emerald-500 rounded-lg flex items-center justify-center mr-3">
                    <Plus className="h-4 w-4 text-white" />
                  </div>
                  Segment Details
                </h3>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="segmentName">Segment Name</Label>
                    <Input
                      id="segmentName"
                      placeholder="Enter segment name..."
                      value={segmentName}
                      onChange={(e) => setSegmentName(e.target.value)}
                    />
                  </div>

                  <div>
                    <Label htmlFor="segmentDescription">Description</Label>
                    <Textarea
                      id="segmentDescription"
                      placeholder="Enter segment description..."
                      value={segmentDescription}
                      onChange={(e) => setSegmentDescription(e.target.value)}
                      rows={3}
                    />
                  </div>

                  <div className="space-y-3 pt-4">
                    <Button 
                      onClick={handleSave}
                      disabled={createMutation.isPending || !segmentName.trim() || rules.length === 0}
                      className="w-full bg-gradient-to-r from-green-500 to-emerald-500 text-white hover:from-green-600 hover:to-emerald-600"
                    >
                      <Save className="h-4 w-4 mr-2" />
                      {createMutation.isPending 
                        ? (isEditMode ? "Updating..." : "Creating...") 
                        : (isEditMode ? "Update Segment" : "Save Segment")
                      }
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            {/* Rule Summary */}
            <div className="modern-card border border-gray-200">
              <div className="p-6">
                <h3 className="text-lg font-semibold text-gray-800 mb-6 flex items-center">
                  <div className="w-8 h-8 bg-gradient-to-br from-orange-500 to-red-500 rounded-lg flex items-center justify-center mr-3">
                    <Settings2 className="h-4 w-4 text-white" />
                  </div>
                  Rule Summary
                </h3>
                {rules.length === 0 ? (
                  <p className="text-gray-500 text-center py-4">
                    No rules defined yet
                  </p>
                ) : (
                  <div className="space-y-2">
                    {rules.map((rule, index) => (
                      <div key={index} className="text-sm">
                        {index > 0 && (
                          <span className="text-blue-600 font-medium">
                            {rule.logicalOperator || "AND"}
                          </span>
                        )}
                        <div className="bg-gray-50 p-2 rounded">
                          <span className="font-medium">{rule.field}</span>
                          <span className="mx-2">{rule.operator}</span>
                          <span className="text-gray-700">
                            {typeof rule.value === 'object' && rule.value !== null && 'from' in rule.value
                              ? `${rule.value.from} to ${rule.value.to}`
                              : String(rule.value)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
