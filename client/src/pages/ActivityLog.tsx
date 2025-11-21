import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Search, Filter, Calendar, User, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";

export default function ActivityLog() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [entityTypeFilter, setEntityTypeFilter] = useState<string>("all");

  const { data: logsResponse, isLoading } = useQuery({
    queryKey: ["/api/activity-logs", { page, limit: 50, search, action: actionFilter !== "all" ? actionFilter : undefined, entityType: entityTypeFilter !== "all" ? entityTypeFilter : undefined }],
  });

  const { data: statsResponse } = useQuery({
    queryKey: ["/api/activity-logs/stats"],
  });

  const logs = (logsResponse as any)?.data?.logs || [];
  const pagination = (logsResponse as any)?.data?.pagination || {};
  const stats = (statsResponse as any)?.data || {};

  const getActionBadgeColor = (action: string) => {
    if (action.includes("login")) return "bg-blue-100 text-blue-800";
    if (action.includes("created")) return "bg-green-100 text-green-800";
    if (action.includes("updated")) return "bg-yellow-100 text-yellow-800";
    if (action.includes("deleted")) return "bg-red-100 text-red-800";
    if (action.includes("recalculated")) return "bg-purple-100 text-purple-800";
    if (action.includes("sent") || action.includes("completed")) return "bg-indigo-100 text-indigo-800";
    return "bg-gray-100 text-gray-800";
  };

  const getEntityIcon = (entityType?: string) => {
    switch (entityType) {
      case "segment":
        return "🎯";
      case "campaign":
        return "📧";
      case "export_job":
        return "📤";
      case "system_job":
        return "⚙️";
      default:
        return "📝";
    }
  };

  return (
    <div className="flex-1 overflow-y-auto dashboard-bg">
      <div className="p-6">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2 text-[#000000] flex items-center gap-3">
            <Activity className="h-8 w-8" />
            Activity Log
          </h1>
          <p className="text-[#707070cc]">Track all platform activities and user actions</p>
        </div>

        {/* Stats Summary */}
        {!isLoading && stats.total && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="modern-card border border-gray-200 p-4">
              <div className="text-2xl font-bold text-gray-800">{stats.total}</div>
              <div className="text-sm text-gray-600">Total Activities</div>
            </div>
            <div className="modern-card border border-gray-200 p-4">
              <div className="text-2xl font-bold text-blue-600">{stats.recentCount}</div>
              <div className="text-sm text-gray-600">Last 24 Hours</div>
            </div>
            <div className="modern-card border border-gray-200 p-4">
              <div className="text-lg font-bold text-gray-800">
                {stats.actionCounts?.[0]?._id || "N/A"}
              </div>
              <div className="text-sm text-gray-600">Most Common Action</div>
            </div>
            <div className="modern-card border border-gray-200 p-4">
              <div className="text-lg font-bold text-gray-800">
                {stats.userCounts?.[0]?._id || "N/A"}
              </div>
              <div className="text-sm text-gray-600">Most Active User</div>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="modern-card border border-gray-200 p-4 mb-6">
          <div className="flex items-center gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search activities..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
                data-testid="input-search-activities"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  data-testid="button-clear-search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="w-48">
              <Select value={actionFilter} onValueChange={setActionFilter}>
                <SelectTrigger data-testid="select-action-filter">
                  <div className="flex items-center">
                    <Filter className="h-4 w-4 mr-2" />
                    <SelectValue placeholder="All Actions" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Actions</SelectItem>
                  <SelectItem value="login">Login</SelectItem>
                  <SelectItem value="logout">Logout</SelectItem>
                  <SelectItem value="segment_created">Segment Created</SelectItem>
                  <SelectItem value="segment_updated">Segment Updated</SelectItem>
                  <SelectItem value="segment_deleted">Segment Deleted</SelectItem>
                  <SelectItem value="segment_recalculated">Segment Recalculated</SelectItem>
                  <SelectItem value="campaign_created">Campaign Created</SelectItem>
                  <SelectItem value="campaign_sent">Campaign Sent</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="w-48">
              <Select value={entityTypeFilter} onValueChange={setEntityTypeFilter}>
                <SelectTrigger data-testid="select-entity-filter">
                  <div className="flex items-center">
                    <Filter className="h-4 w-4 mr-2" />
                    <SelectValue placeholder="All Types" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="segment">Segments</SelectItem>
                  <SelectItem value="campaign">Campaigns</SelectItem>
                  <SelectItem value="export_job">Export Jobs</SelectItem>
                  <SelectItem value="system_job">System Jobs</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {(search || actionFilter !== "all" || entityTypeFilter !== "all") && (
            <div className="mt-3 text-sm text-gray-600">
              Showing {logs.length} of {pagination.total} activities
            </div>
          )}
        </div>

        {/* Activity Feed */}
        {isLoading ? (
          <div className="space-y-3">
            {[...Array(10)].map((_, i) => (
              <Skeleton key={i} className="h-20" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="modern-card border border-gray-200 p-8 text-center">
            <Activity className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No activities found</h3>
            <p className="text-gray-500">Try adjusting your search or filter criteria</p>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {logs.map((log: any) => (
                <div
                  key={log._id}
                  className="modern-card border border-gray-200 p-4 hover:shadow-md transition-shadow"
                  data-testid={`activity-log-${log._id}`}
                >
                  <div className="flex items-start gap-4">
                    <div className="text-2xl">{getEntityIcon(log.entityType)}</div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <Badge className={getActionBadgeColor(log.action)}>
                          {log.action.replace(/_/g, " ").toUpperCase()}
                        </Badge>
                        <span className="text-sm text-gray-600">by</span>
                        <span className="text-sm font-medium text-gray-800 flex items-center gap-1">
                          <User className="h-3 w-3" />
                          {log.username}
                        </span>
                        <span className="text-sm text-gray-400 flex items-center gap-1 ml-auto">
                          <Calendar className="h-3 w-3" />
                          {format(new Date(log.timestamp), "MMM dd, yyyy 'at' HH:mm:ss")}
                        </span>
                      </div>
                      <p className="text-gray-700">{log.details}</p>
                      {log.entityName && (
                        <p className="text-sm text-gray-500 mt-1">
                          Entity: <span className="font-medium">{log.entityName}</span>
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            {pagination.pages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-6">
                <Button
                  variant="outline"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                  data-testid="button-prev-page"
                >
                  Previous
                </Button>
                <span className="text-sm text-gray-600">
                  Page {page} of {pagination.pages}
                </span>
                <Button
                  variant="outline"
                  disabled={page === pagination.pages}
                  onClick={() => setPage(page + 1)}
                  data-testid="button-next-page"
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
