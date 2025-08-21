import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Database, Users, CheckCircle, AlertCircle, Clock, BarChart3, Layers, Zap } from "lucide-react";
import Header from "@/components/Header";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";

interface AggregationStats {
  sourceCollections: {
    sf_users: number;
    sf_user_profile: number;
    sf_sitefinity_profile: number;
  };
  joinStats: {
    usersWithProfile: number;
    usersWithSitefinity: number;
    completeJoinCount: number;
  };
  all_users_collection: {
    exists: boolean;
    count: number;
    lastUpdated: string | null;
  };
  dataCompleteness: {
    phoneNumbers: number;
    emailConsent: number;
    smsConsent: number;
    completeProfiles: number;
  };
}

interface ProcessingStatus {
  isProcessing: boolean;
  currentBatch: number;
  totalBatches: number;
  processedUsers: number;
  totalUsers: number;
  startTime: string | null;
  estimatedCompletion: string | null;
  errors: string[];
}

export default function UsersAggregation() {
  const [processingStatus, setProcessingStatus] = useState<ProcessingStatus>({
    isProcessing: false,
    currentBatch: 0,
    totalBatches: 0,
    processedUsers: 0,
    totalUsers: 0,
    startTime: null,
    estimatedCompletion: null,
    errors: []
  });

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch aggregation statistics
  const {
    data: stats,
    isLoading: isLoadingStats,
    refetch: refetchStats
  } = useQuery({
    queryKey: ["/api/aggregation/stats"],
    queryFn: async () => {
      const response = await fetch("/api/aggregation/stats");
      return response.json();
    },
    refetchInterval: processingStatus.isProcessing ? 2000 : 30000, // Refresh every 2s during processing
  });

  // Create full aggregation mutation
  const createAggregationMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/users/create-aggregation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      if (!response.ok) throw new Error('Failed to create aggregation');
      return response.json();
    },
    onSuccess: (data) => {
      setProcessingStatus(prev => ({ ...prev, isProcessing: false }));
      toast({
        title: "Aggregation Completed",
        description: `Successfully created 'all_users' collection with ${data.data.processedUsers} users`,
      });
      refetchStats();
    },
    onError: (error) => {
      setProcessingStatus(prev => ({ ...prev, isProcessing: false }));
      toast({
        title: "Aggregation Failed",
        description: error instanceof Error ? error.message : "Unknown error occurred",
        variant: "destructive"
      });
    }
  });

  // Recreate aggregation mutation (drops and recreates collection)
  const recreateAggregationMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/users/recreate-aggregation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      if (!response.ok) throw new Error('Failed to recreate aggregation');
      return response.json();
    },
    onSuccess: (data) => {
      setProcessingStatus(prev => ({ ...prev, isProcessing: false }));
      toast({
        title: "Aggregation Recreated",
        description: `Successfully recreated 'all_users' collection with ${data.data.processedUsers} users`,
      });
      refetchStats();
    },
    onError: (error) => {
      setProcessingStatus(prev => ({ ...prev, isProcessing: false }));
      toast({
        title: "Recreation Failed",
        description: error instanceof Error ? error.message : "Unknown error occurred",
        variant: "destructive"
      });
    }
  });

  // Batch processing mutation (1000 users per batch)
  const batchProcessMutation = useMutation({
    mutationFn: async (batchData: { batchSize: number; startFrom: number }) => {
      const response = await fetch('/api/aggregation/batch-process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(batchData)
      });
      if (!response.ok) throw new Error('Failed to process batch');
      return response.json();
    },
    onSuccess: (data) => {
      setProcessingStatus(prev => ({
        ...prev,
        currentBatch: data.data.batchNumber,
        processedUsers: data.data.processedUsers,
        isProcessing: data.data.hasMoreBatches
      }));
      
      if (!data.data.hasMoreBatches) {
        toast({
          title: "Batch Processing Complete",
          description: `Processed ${data.data.processedUsers} users in total`,
        });
        refetchStats();
      }
    },
    onError: (error) => {
      setProcessingStatus(prev => ({ 
        ...prev, 
        isProcessing: false,
        errors: [...prev.errors, error instanceof Error ? error.message : "Unknown error"]
      }));
    }
  });

  const handleStartBatchProcessing = () => {
    const totalUsers = stats?.data?.sourceCollections?.sf_users || 0;
    const batchSize = 1000;
    const totalBatches = Math.ceil(totalUsers / batchSize);

    setProcessingStatus({
      isProcessing: true,
      currentBatch: 0,
      totalBatches,
      processedUsers: 0,
      totalUsers,
      startTime: new Date().toISOString(),
      estimatedCompletion: null,
      errors: []
    });

    // Start first batch
    batchProcessMutation.mutate({ batchSize, startFrom: 0 });
  };

  const aggregationData: AggregationStats | null = stats?.data || null;

  return (
    <div className="space-y-8">
      <Header
        title="Users Aggregation"
        description="Monitor and manage the MongoDB 3-table join aggregation process for optimized user data access"
      />

      {/* Quick Actions at Top */}
      <Card className="border-2 border-blue-200 bg-blue-50">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2 text-blue-800">
            <Zap className="h-5 w-5" />
            <span>Quick Actions</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex space-x-4">
            <Button
              onClick={() => createAggregationMutation.mutate()}
              disabled={createAggregationMutation.isPending || processingStatus.isProcessing}
              size="lg"
              data-testid="button-create-aggregation-top"
            >
              <Zap className="h-4 w-4 mr-2" />
              {createAggregationMutation.isPending ? "Creating..." : "Create Aggregation"}
            </Button>

            <Button
              onClick={() => recreateAggregationMutation.mutate()}
              disabled={recreateAggregationMutation.isPending || processingStatus.isProcessing}
              variant="destructive"
              size="lg"
              data-testid="button-recreate-aggregation-top"
            >
              <Database className="h-4 w-4 mr-2" />
              {recreateAggregationMutation.isPending ? "Recreating..." : "Recreate Collection"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Processing Status Banner */}
      {processingStatus.isProcessing && (
        <Card className="border-blue-200 bg-blue-50">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2">
                <Clock className="h-5 w-5 text-blue-600 animate-spin" />
                <span className="font-semibold text-blue-800">Processing in Progress</span>
              </div>
              <Badge variant="secondary">
                Batch {processingStatus.currentBatch} of {processingStatus.totalBatches}
              </Badge>
            </div>
            <Progress 
              value={(processingStatus.processedUsers / processingStatus.totalUsers) * 100} 
              className="mb-2"
            />
            <div className="text-sm text-blue-700">
              {processingStatus.processedUsers.toLocaleString()} of {processingStatus.totalUsers.toLocaleString()} users processed
            </div>
          </CardContent>
        </Card>
      )}

      {/* Source Collections Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">SF Users</CardTitle>
            <Database className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoadingStats ? "..." : aggregationData?.sourceCollections?.sf_users?.toLocaleString() || "0"}
            </div>
            <p className="text-xs text-muted-foreground">Primary user records</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">User Profiles</CardTitle>
            <Users className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoadingStats ? "..." : aggregationData?.sourceCollections?.sf_user_profile?.toLocaleString() || "0"}
            </div>
            <p className="text-xs text-muted-foreground">Profile connector records</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Sitefinity Profiles</CardTitle>
            <Layers className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoadingStats ? "..." : aggregationData?.sourceCollections?.sf_sitefinity_profile?.toLocaleString() || "0"}
            </div>
            <p className="text-xs text-muted-foreground">Enriched profile data</p>
          </CardContent>
        </Card>
      </div>

      {/* Join Statistics */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <BarChart3 className="h-5 w-5" />
            <span>3-Table Join Analysis</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="text-center">
              <div className="text-3xl font-bold text-green-600 mb-2">
                {aggregationData?.joinStats?.usersWithProfile?.toLocaleString() || "0"}
              </div>
              <div className="text-sm text-gray-600">Users with Profile Data</div>
              <div className="text-xs text-gray-500 mt-1">
                {aggregationData?.sourceCollections?.sf_users ? 
                  `${Math.round((aggregationData.joinStats.usersWithProfile / aggregationData.sourceCollections.sf_users) * 100)}% coverage` 
                  : "0% coverage"}
              </div>
            </div>

            <div className="text-center">
              <div className="text-3xl font-bold text-blue-600 mb-2">
                {aggregationData?.joinStats?.usersWithSitefinity?.toLocaleString() || "0"}
              </div>
              <div className="text-sm text-gray-600">Users with Sitefinity Data</div>
              <div className="text-xs text-gray-500 mt-1">
                {aggregationData?.sourceCollections?.sf_users ? 
                  `${Math.round((aggregationData.joinStats.usersWithSitefinity / aggregationData.sourceCollections.sf_users) * 100)}% coverage` 
                  : "0% coverage"}
              </div>
            </div>

            <div className="text-center">
              <div className="text-3xl font-bold text-purple-600 mb-2">
                {aggregationData?.joinStats?.completeJoinCount?.toLocaleString() || "0"}
              </div>
              <div className="text-sm text-gray-600">Complete 3-Table Joins</div>
              <div className="text-xs text-gray-500 mt-1">
                {aggregationData?.sourceCollections?.sf_users ? 
                  `${Math.round((aggregationData.joinStats.completeJoinCount / aggregationData.sourceCollections.sf_users) * 100)}% complete` 
                  : "0% complete"}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Data Completeness Analysis */}
      <Card>
        <CardHeader>
          <CardTitle>Data Completeness Analysis</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="text-center p-4 bg-blue-50 rounded-lg">
              <div className="text-2xl font-bold text-blue-600">
                {aggregationData?.dataCompleteness?.phoneNumbers?.toLocaleString() || "0"}
              </div>
              <div className="text-sm text-blue-700">Phone Numbers</div>
            </div>

            <div className="text-center p-4 bg-green-50 rounded-lg">
              <div className="text-2xl font-bold text-green-600">
                {aggregationData?.dataCompleteness?.emailConsent?.toLocaleString() || "0"}
              </div>
              <div className="text-sm text-green-700">Email Consent</div>
            </div>

            <div className="text-center p-4 bg-purple-50 rounded-lg">
              <div className="text-2xl font-bold text-purple-600">
                {aggregationData?.dataCompleteness?.smsConsent?.toLocaleString() || "0"}
              </div>
              <div className="text-sm text-purple-700">SMS Consent</div>
            </div>

            <div className="text-center p-4 bg-orange-50 rounded-lg">
              <div className="text-2xl font-bold text-orange-600">
                {aggregationData?.dataCompleteness?.completeProfiles?.toLocaleString() || "0"}
              </div>
              <div className="text-sm text-orange-700">Complete Profiles</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Aggregated Collection Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span className="flex items-center space-x-2">
              <Database className="h-5 w-5" />
              <span>All Users Collection Status</span>
            </span>
            {aggregationData?.all_users_collection?.exists ? (
              <Badge className="bg-green-100 text-green-800">
                <CheckCircle className="h-3 w-3 mr-1" />
                Active
              </Badge>
            ) : (
              <Badge variant="secondary">
                <AlertCircle className="h-3 w-3 mr-1" />
                Not Created
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-sm font-medium">Collection Size:</span>
              <span className="text-lg font-bold">
                {aggregationData?.all_users_collection?.count?.toLocaleString() || "0"} users
              </span>
            </div>
            
            {aggregationData?.all_users_collection?.lastUpdated && (
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium">Last Updated:</span>
                <span className="text-sm text-gray-600">
                  {new Date(aggregationData.all_users_collection.lastUpdated).toLocaleString()}
                </span>
              </div>
            )}

            <Separator />

            <div className="flex flex-col space-y-3">
              <div className="flex space-x-3">
                <Button
                  onClick={() => createAggregationMutation.mutate()}
                  disabled={createAggregationMutation.isPending || processingStatus.isProcessing}
                  className="flex-1"
                  data-testid="button-full-aggregation"
                >
                  <Zap className="h-4 w-4 mr-2" />
                  {createAggregationMutation.isPending ? "Creating..." : "Create Full Aggregation"}
                </Button>

                <Button
                  onClick={handleStartBatchProcessing}
                  disabled={batchProcessMutation.isPending || processingStatus.isProcessing}
                  variant="outline"
                  className="flex-1"
                  data-testid="button-batch-processing"
                >
                  <Layers className="h-4 w-4 mr-2" />
                  {processingStatus.isProcessing ? "Processing..." : "Start Batch Processing (1000/batch)"}
                </Button>
              </div>

              {aggregationData?.all_users_collection?.exists && (
                <Button
                  onClick={() => recreateAggregationMutation.mutate()}
                  disabled={recreateAggregationMutation.isPending || processingStatus.isProcessing}
                  variant="destructive"
                  className="w-full"
                  data-testid="button-recreate-aggregation"
                >
                  <Database className="h-4 w-4 mr-2" />
                  {recreateAggregationMutation.isPending ? "Recreating..." : "Recreate All Users Collection"}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error Log */}
      {processingStatus.errors.length > 0 && (
        <Card className="border-red-200">
          <CardHeader>
            <CardTitle className="text-red-600 flex items-center space-x-2">
              <AlertCircle className="h-5 w-5" />
              <span>Processing Errors</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {processingStatus.errors.map((error, index) => (
                <div key={index} className="text-sm text-red-600 bg-red-50 p-2 rounded">
                  {error}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}