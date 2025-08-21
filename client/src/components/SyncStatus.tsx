import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Database, CheckCircle } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

interface SyncStatusData {
  isRunning: boolean;
  lastSyncTime: string | null;
  postgresCount: number;
  mongoCount: number;
  syncProgress: number;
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

  const { isRunning, lastSyncTime, postgresCount, mongoCount, syncProgress } = syncStatus.data;

  return (
    <div className="space-y-3 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
      <div className="flex items-center justify-between">
        <h3 className="font-medium flex items-center gap-2">
          <Database className="h-4 w-4" />
          Database Sync Status
        </h3>
        
        {isRunning ? (
          <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
            <Loader2 className="h-3 w-3 animate-spin mr-1" />
            Syncing...
          </Badge>
        ) : (
          <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
            <CheckCircle className="h-3 w-3 mr-1" />
            Ready
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <div className="text-gray-600 dark:text-gray-400">PostgreSQL Users</div>
          <div className="font-medium">{postgresCount.toLocaleString()}</div>
        </div>
        <div>
          <div className="text-gray-600 dark:text-gray-400">MongoDB Available</div>
          <div className="font-medium">{mongoCount.toLocaleString()}</div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-gray-600 dark:text-gray-400">Sync Progress</span>
          <span className="font-medium">{syncProgress}%</span>
        </div>
        <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
          <div 
            className="bg-blue-600 h-2 rounded-full transition-all duration-300" 
            style={{ width: `${Math.min(syncProgress, 100)}%` }}
          />
        </div>
      </div>

      {lastSyncTime && (
        <div className="text-xs text-gray-500">
          Last sync: {new Date(lastSyncTime).toLocaleString()}
        </div>
      )}

      <Button 
        onClick={handleTriggerSync}
        disabled={isRunning}
        size="sm"
        className="w-full"
        data-testid="button-trigger-sync"
      >
        {isRunning ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Syncing in Progress...
          </>
        ) : (
          <>
            <Database className="h-4 w-4 mr-2" />
            Update Database
          </>
        )}
      </Button>
    </div>
  );
}