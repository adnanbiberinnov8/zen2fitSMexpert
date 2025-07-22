import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { RefreshCw, Database, Clock, CheckCircle, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

interface SyncStatus {
  lastSyncTime: string | null;
  postgresCount: number;
  mongoCount: number;
  needsSync: boolean;
}

interface SyncButtonProps {
  onSyncComplete?: () => void;
}

export function SyncButton({ onSyncComplete }: SyncButtonProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Get sync status
  const { data: syncStatus, isLoading: statusLoading } = useQuery<{ success: boolean; data: SyncStatus }>({
    queryKey: ["/api/users/sync-status"],
    queryFn: async () => {
      const response = await fetch('/api/users/sync-status');
      return response.json();
    },
    refetchInterval: 30000, // Refetch every 30 seconds
  });

  // Sync mutation
  const syncMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/users/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      return response.json();
    },
    onSuccess: (data) => {
      if (data.success) {
        const { synced, skipped, errors } = data.data || { synced: 0, skipped: 0, errors: 0 };
        toast({
          title: "Sync Completed",
          description: synced > 0 
            ? `✨ Added ${synced} new users to PostgreSQL${skipped > 0 ? ` (${skipped} existing users skipped)` : ''}`
            : skipped > 0 
            ? `All ${skipped} users already synced - PostgreSQL is up to date`
            : "Sync completed",
        });
        // Invalidate and refetch
        queryClient.invalidateQueries({ queryKey: ["/api/users/sync-status"] });
        queryClient.invalidateQueries({ queryKey: ["/api/users/all"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
        onSyncComplete?.();
      } else {
        toast({
          title: "Sync Failed",
          description: data.error || "Failed to sync users",
          variant: "destructive",
        });
      }
    },
    onError: (error) => {
      toast({
        title: "Sync Error",
        description: error instanceof Error ? error.message : "An error occurred during sync",
        variant: "destructive",
      });
    },
  });

  const status = syncStatus?.data;

  return (
    <div className="flex items-center space-x-3">
      {/* Sync Status Info */}
      {status && (
        <div className="flex items-center space-x-2 text-sm text-gray-600">
          <Database className="h-4 w-4" />
          <span>PG: {status.postgresCount.toLocaleString()}</span>
          <span className="text-gray-400">|</span>
          <span>Mongo: {status.mongoCount.toLocaleString()}</span>
          
          {status.lastSyncTime && (
            <>
              <span className="text-gray-400">|</span>
              <div className="flex items-center space-x-1">
                <Clock className="h-3 w-3" />
                <span>{new Date(status.lastSyncTime).toLocaleString()}</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* Sync Status Badge */}
      {status && (
        <Badge 
          variant={status.needsSync ? "destructive" : "default"}
          className={`${status.needsSync 
            ? "bg-orange-100 text-orange-800 border-orange-200" 
            : "bg-green-100 text-green-800 border-green-200"
          }`}
        >
          {status.needsSync ? (
            <div className="flex items-center space-x-1">
              <AlertCircle className="h-3 w-3" />
              <span>Sync Needed</span>
            </div>
          ) : (
            <div className="flex items-center space-x-1">
              <CheckCircle className="h-3 w-3" />
              <span>Up to Date</span>
            </div>
          )}
        </Badge>
      )}

      {/* Sync Button */}
      <Button
        onClick={() => syncMutation.mutate()}
        disabled={syncMutation.isPending || statusLoading}
        variant="outline"
        size="sm"
        className="bg-gradient-to-r from-purple-50 to-blue-50 hover:from-purple-100 hover:to-blue-100 border-purple-200"
      >
        <RefreshCw className={`h-4 w-4 mr-2 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
        {syncMutation.isPending ? 'Syncing...' : 'Sync from MongoDB'}
      </Button>
    </div>
  );
}