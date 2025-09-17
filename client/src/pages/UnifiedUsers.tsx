import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Database, Users, RefreshCw, Play, Check, AlertCircle, Loader2 } from "lucide-react";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface UnifiedStats {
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

export default function UnifiedUsers() {
  const [isCreating, setIsCreating] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: statsResponse, isLoading, refetch } = useQuery({
    queryKey: ["/api/aggregation/stats"],
    refetchInterval: 5000, // Refresh every 5 seconds while active
    staleTime: 2000,
  });

  const stats: UnifiedStats = (statsResponse as any)?.data || {};

  const createUnifiedCollectionMutation = useMutation({
    mutationFn: () => apiRequest("/api/aggregation/create-enhanced", "POST", {}, {
      'X-API-Key': 'default_key' // Required for enhanced endpoint
    }),
    onMutate: () => {
      setIsCreating(true);
    },
    onSuccess: (data: any) => {
      toast({
        title: "Success",
        description: data.message || "Unified collection created successfully",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/aggregation/stats"] });
      setIsCreating(false);
    },
    onError: (error: any) => {
      console.error("Error creating unified collection:", error);
      toast({
        title: "Error",
        description: error.details || "Failed to create unified collection",
        variant: "destructive",
      });
      setIsCreating(false);
    },
  });

  const handleCreateUnified = () => {
    createUnifiedCollectionMutation.mutate();
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <Header title="Unified User Collection" description="Combine SF users and newsletter users into a single collection" />
      <div className="p-6">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold mb-2 text-[#000000] flex items-center gap-3">
              <Database className="h-8 w-8" />
              Unified User Collection
            </h1>
            <p className="text-[#5e5e5ecc]">
              Combine SF users and newsletter users into a single unified collection
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button
              onClick={() => refetch()}
              variant="outline"
              size="sm"
              disabled={isLoading}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Status Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          {/* Collection Status */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Database className="h-5 w-5" />
                Collection Status
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-4 w-40" />
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Status:</span>
                    <Badge variant={stats.all_users_collection?.exists ? "default" : "secondary"}>
                      {stats.all_users_collection?.exists ? "Created" : "Not Created"}
                    </Badge>
                  </div>
                  
                  {stats.all_users_collection?.exists ? (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-gray-600">Total Users:</span>
                        <span className="text-lg font-semibold text-blue-600">
                          {(stats.all_users_collection.count || 0).toLocaleString()}
                        </span>
                      </div>
                      {stats.all_users_collection.lastUpdated && (
                        <div className="text-xs text-gray-500">
                          Last updated: {new Date(stats.all_users_collection.lastUpdated).toLocaleString()}
                        </div>
                      )}
                    </>
                  ) : (
                    <Alert>
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>
                        Unified collection not created yet. Click "Create Collection" to combine SF users and newsletter users.
                      </AlertDescription>
                    </Alert>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Source Collections Stats */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Users className="h-5 w-5" />
                Source Collections
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {isLoading ? (
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="flex justify-between">
                      <Skeleton className="h-4 w-24" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">SF Users:</span>
                    <span className="font-medium">{(stats.sourceCollections?.sf_users || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">User Profiles:</span>
                    <span className="font-medium">{(stats.sourceCollections?.sf_user_profile || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Sitefinity:</span>
                    <span className="font-medium">{(stats.sourceCollections?.sf_sitefinity_profile || 0).toLocaleString()}</span>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Data Quality */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Check className="h-5 w-5" />
                Data Quality
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {isLoading ? (
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="flex justify-between">
                      <Skeleton className="h-4 w-24" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Complete Join:</span>
                    <span className="font-medium">{(stats.joinStats?.completeJoinCount || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">With Profile:</span>
                    <span className="font-medium">{(stats.joinStats?.usersWithProfile || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">With Phone:</span>
                    <span className="font-medium">{(stats.dataCompleteness?.phoneNumbers || 0).toLocaleString()}</span>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Action Panel */}
        <Card>
          <CardHeader>
            <CardTitle>Collection Management</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!stats.all_users_collection?.exists ? (
              <div className="space-y-4">
                <p className="text-gray-600">
                  Create a unified collection that combines SF users (with 3-table joins) and newsletter users 
                  while preventing email duplicates. This will:
                </p>
                <ul className="list-disc list-inside text-sm text-gray-600 space-y-1 ml-4">
                  <li>Fetch all SF users with enriched profile data</li>
                  <li>Fetch all newsletter users from manual_raw_contacts</li>
                  <li>Skip newsletter users whose emails already exist in SF data</li>
                  <li>Add userType field ("user" for SF, "newsletter" for newsletter users)</li>
                  <li>Create optimized all_users collection for faster queries</li>
                </ul>
                <Button
                  onClick={handleCreateUnified}
                  disabled={isCreating || createUnifiedCollectionMutation.isPending}
                  className="bg-blue-600 hover:bg-blue-700"
                  data-testid="button-create-unified"
                >
                  {isCreating || createUnifiedCollectionMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Creating Collection...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 mr-2" />
                      Create Unified Collection
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <Alert className="bg-green-50 border-green-200">
                  <Check className="h-4 w-4 text-green-600" />
                  <AlertDescription className="text-green-800">
                    Unified collection is ready! You can now use enhanced user aggregation 
                    with combined SF and newsletter users.
                  </AlertDescription>
                </Alert>
                <Button
                  onClick={handleCreateUnified}
                  disabled={isCreating || createUnifiedCollectionMutation.isPending}
                  variant="outline"
                  data-testid="button-recreate-unified"
                >
                  {isCreating || createUnifiedCollectionMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Recreating...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Recreate Collection
                    </>
                  )}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}