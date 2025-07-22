import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Settings2, Save, Eye, Plus } from "lucide-react";
import Header from "@/components/Header";
import RuleBuilder from "@/components/RuleBuilder";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { previewSegment, createSegment } from "@/lib/api";
import type { SegmentRule, User } from "@shared/schema";

export default function RuleEngine() {
  const [rules, setRules] = useState<SegmentRule[]>([]);
  const [segmentName, setSegmentName] = useState("");
  const [segmentDescription, setSegmentDescription] = useState("");
  const [previewData, setPreviewData] = useState<{ users: User[]; count: number } | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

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
    mutationFn: () => createSegment({
      name: segmentName,
      description: segmentDescription,
      rules,
    }),
    onSuccess: (response) => {
      if (response.success) {
        toast({
          title: "Segment Created",
          description: `Segment "${segmentName}" created successfully`,
        });
        // Reset form
        setRules([]);
        setSegmentName("");
        setSegmentDescription("");
        setPreviewData(null);
        // Invalidate segments cache
        queryClient.invalidateQueries({ queryKey: ["/api/segments"] });
      } else {
        toast({
          title: "Creation Failed",
          description: response.error || "Failed to create segment",
          variant: "destructive",
        });
      }
    },
    onError: () => {
      toast({
        title: "Creation Failed",
        description: "An error occurred while creating the segment",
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
    <div className="flex-1 overflow-y-auto">
      <Header 
        title="Rule Engine" 
        description="Create and manage segment rules with advanced conditions" 
      />

      <main className="p-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Rule Builder */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="material-shadow-1">
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Settings2 className="h-5 w-5 mr-2" />
                  Rule Builder
                </CardTitle>
              </CardHeader>
              <CardContent>
                <RuleBuilder
                  rules={rules}
                  onChange={setRules}
                  onPreview={handlePreview}
                  previewCount={previewData?.count}
                  isLoading={previewMutation.isPending}
                />
              </CardContent>
            </Card>

            {/* Preview Results */}
            {previewData && (
              <Card className="material-shadow-1">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span className="flex items-center">
                      <Eye className="h-5 w-5 mr-2" />
                      Preview Results
                    </span>
                    <Badge variant="default">
                      {previewData.count} users
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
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
                </CardContent>
              </Card>
            )}
          </div>

          {/* Segment Details */}
          <div className="space-y-6">
            <Card className="material-shadow-1">
              <CardHeader>
                <CardTitle>Segment Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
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
                    className="w-full"
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {createMutation.isPending ? "Creating..." : "Save Segment"}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Rule Summary */}
            <Card className="material-shadow-1">
              <CardHeader>
                <CardTitle>Rule Summary</CardTitle>
              </CardHeader>
              <CardContent>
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
                          <span className="text-gray-700">{rule.value}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
