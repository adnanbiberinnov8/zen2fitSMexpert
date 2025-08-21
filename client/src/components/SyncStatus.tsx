import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Database, CheckCircle } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

interface SyncStatusData {
  isRunning: boolean;
  lastSyncTime: string | null;
  mongoCount: number;
  needsSync: boolean;
}

export function SyncStatus() {
  const { data: syncStatus, isLoading, refetch } = useQuery<{ success: boolean; data: SyncStatusData }>({
    queryKey: ['/api/sync/status'],
    refetchInterval: 5000, // Poll every 5 seconds
  });

  const handleTriggerSync = async () => {
    try {
      const response = await fetch('/api/users/sync', { 
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      // Refetch status after triggering sync
      setTimeout(() => refetch(), 1000);
    } catch (error) {
      console.error('Sync trigger failed:', error);
    }
  };

  if (isLoading || !syncStatus?.data) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading sync status...
      </div>
    );
  }

  const { isRunning, lastSyncTime, mongoCount, needsSync } = syncStatus.data;

  return (
    <div className="space-y-3 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
      <div className="flex items-center justify-between">
        <h3 className="font-medium flex items-center gap-2">
          <Database className="h-4 w-4" />
          MongoDB Database Status
        </h3>
        
        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
          <CheckCircle className="h-3 w-3 mr-1" />
          MongoDB Ready
        </Badge>
      </div>

      <div className="text-sm">
        <div className="text-gray-600 dark:text-gray-400">Total Users in MongoDB</div>
        <div className="font-medium text-lg">{mongoCount?.toLocaleString() || '0'}</div>
      </div>

      <div className="text-sm">
        <div className="text-gray-600 dark:text-gray-400">Database Status</div>
        <div className="font-medium text-green-600">MongoDB-Only Architecture - No Sync Required</div>
      </div>

      {lastSyncTime && (
        <div className="text-xs text-gray-500">
          Last sync: {new Date(lastSyncTime).toLocaleString()}
        </div>
      )}

      <Button 
        onClick={handleTriggerSync}
        disabled={!needsSync}
        size="sm"
        className="w-full"
        data-testid="button-trigger-sync"
        variant="outline"
      >
        <CheckCircle className="h-4 w-4 mr-2" />
        MongoDB Ready - No Action Needed
      </Button>
    </div>
  );
}