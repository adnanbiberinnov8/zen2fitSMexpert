import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Plus,
  Mail,
  Users,
  BarChart3,
  Copy,
  Play,
  Pause,
  FileText,
  Calendar,
  CheckCircle,
  AlertCircle,
  Clock,
  Edit,
  Trash2,
  MoreVertical,
  XCircle,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Search,
  Palette
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import EmailBuilder from "./EmailBuilder";

interface Campaign {
  id: string;
  name: string;
  slug: string;
  folder?: string;
  segment_id: string;
  sendgrid_template_id: string;
  status: "draft" | "scheduled" | "queued" | "sending" | "paused" | "completed" | "failed";
  stats: {
    processed: number;
    delivered: number;
    opens: number;
    unique_opens: number;
    clicks: number;
    unique_clicks: number;
    bounces: number;
    spam: number;
    blocks: number;
    deferred: number;
  };
  created_at: string;
  updated_at: string;
  send_at?: number;
}

export default function Campaigns() {
  const [filters, setFilters] = useState({
    status: "all",
    sortBy: "updated_at",
    sortOrder: "desc" as "asc" | "desc",
    page: 0,
    limit: 20
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const { toast } = useToast();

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

  const { data: campaigns, isLoading, error } = useQuery({
    queryKey: ["/api/campaigns", filters.status, filters.page, filters.limit],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.status !== "all") params.append("status", filters.status);
      params.append("page", filters.page.toString());
      params.append("limit", filters.limit.toString());
      const res = await fetch(`/api/campaigns?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch campaigns");
      return res.json();
    },
    enabled: true,
  });

  const cloneMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      return apiRequest(`/api/campaigns/${campaignId}/clone`, "POST", {});
    },
    onSuccess: () => {
      toast({ title: "Campaign cloned successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to clone campaign", description: error.message, variant: "destructive" });
    }
  });

  const statusActions = useMutation({
    mutationFn: async ({ campaignId, action }: { campaignId: string; action: string }) => {
      return apiRequest(`/api/campaigns/${campaignId}/${action}`, "POST");
    },
    onSuccess: (_, { action }) => {
      toast({ title: `Campaign ${action}ed successfully` });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
    },
    onError: (error: Error, { action }) => {
      toast({ title: `Failed to ${action} campaign`, description: error.message, variant: "destructive" });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      return apiRequest(`/api/campaigns/${campaignId}`, "DELETE");
    },
    onSuccess: () => {
      toast({ title: "Campaign deleted successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete campaign", description: error.message, variant: "destructive" });
    }
  });

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed": return <CheckCircle className="h-4 w-4" />;
      case "failed": return <AlertCircle className="h-4 w-4" />;
      case "sending": case "queued": return <Clock className="h-4 w-4" />;
      case "scheduled": return <Calendar className="h-4 w-4" />;
      default: return <FileText className="h-4 w-4" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed": return "bg-green-500/10 text-green-700 border-green-500/20";
      case "failed": return "bg-red-500/10 text-red-700 border-red-500/20";
      case "sending": return "bg-blue-500/10 text-blue-700 border-blue-500/20";
      case "queued": return "bg-yellow-500/10 text-yellow-700 border-yellow-500/20";
      case "scheduled": return "bg-purple-500/10 text-purple-700 border-purple-500/20";
      case "paused": return "bg-orange-500/10 text-orange-700 border-orange-500/20";
      default: return "bg-gray-500/10 text-gray-700 border-gray-500/20";
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  const campaignList = (campaigns as any)?.data || [];
  const pagination = (campaigns as any)?.pagination || { page: 0, limit: 20, total: 0, totalPages: 0 };

  // Filter and sort campaigns locally (must be before useMemo to satisfy hooks rules)
  const filteredAndSortedCampaigns = useMemo(() => {
    return campaignList
      .filter((campaign: Campaign) => 
        (filters.status === "all" || campaign.status === filters.status) &&
        (searchQuery === "" || campaign.name.toLowerCase().includes(searchQuery.toLowerCase())) &&
        (selectedFolder === null || (campaign.folder || "_root") === selectedFolder)
      )
      .sort((a: Campaign, b: Campaign) => {
        let aValue: any;
        let bValue: any;
        
        switch (filters.sortBy) {
          case "name":
            aValue = a.name.toLowerCase();
            bValue = b.name.toLowerCase();
            break;
          case "status":
            aValue = a.status;
            bValue = b.status;
            break;
          case "created_at":
            aValue = new Date(a.created_at).getTime();
            bValue = new Date(b.created_at).getTime();
            break;
          case "updated_at":
          default:
            aValue = new Date(a.updated_at).getTime();
            bValue = new Date(b.updated_at).getTime();
            break;
        }
        
        if (aValue < bValue) return filters.sortOrder === "asc" ? -1 : 1;
        if (aValue > bValue) return filters.sortOrder === "asc" ? 1 : -1;
        return 0;
      });
  }, [campaignList, filters.status, filters.sortBy, filters.sortOrder, searchQuery, selectedFolder]);

  // Get all folders from unfiltered list (for dropdown)
  const allFolders = useMemo(() => {
    const folders = new Set<string>();
    campaignList.forEach((campaign: Campaign) => {
      const folder = campaign.folder || "_root";
      if (folder !== "_root") {
        folders.add(folder);
      }
    });
    return Array.from(folders).sort();
  }, [campaignList]);

  // Group campaigns by folder
  const campaignsByFolder = useMemo(() => {
    const groups: Record<string, Campaign[]> = {};
    
    filteredAndSortedCampaigns.forEach((campaign: Campaign) => {
      const folder = campaign.folder || "_root";
      if (!groups[folder]) {
        groups[folder] = [];
      }
      groups[folder].push(campaign);
    });
    
    // Sort folders alphabetically, but keep _root first
    const sortedFolders = Object.keys(groups).sort((a, b) => {
      if (a === "_root") return -1;
      if (b === "_root") return 1;
      return a.localeCompare(b);
    });
    
    return { groups, sortedFolders };
  }, [filteredAndSortedCampaigns]);

  if (isLoading) {
    return (
      <div className="container mx-auto p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-1/3"></div>
          <div className="grid gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-32 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container mx-auto p-6">
        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">Error Loading Campaigns</h3>
              <p className="text-gray-600">{error instanceof Error ? error.message : "Unknown error"}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 sm:px-6 py-4 sm:py-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Email Campaigns</h1>
          <p className="text-sm sm:text-base text-gray-600">Create and manage targeted email campaigns</p>
        </div>
      </div>

      <Tabs defaultValue="campaigns" className="mb-6">
        <TabsList>
          <TabsTrigger value="campaigns"><Mail className="w-4 h-4 mr-1.5" />Campaigns</TabsTrigger>
          <TabsTrigger value="email-builder"><Palette className="w-4 h-4 mr-1.5" />Email Builder</TabsTrigger>
        </TabsList>

        <TabsContent value="campaigns">
      <div className="flex items-center gap-3 mb-4">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search campaigns..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
              data-testid="search-campaigns"
            />
          </div>
          <Link href="/campaigns/new">
            <Button data-testid="button-create-campaign" className="w-full sm:w-auto">
              <Plus className="h-4 w-4 mr-2" />
              New Campaign
            </Button>
          </Link>
        </div>

      <div className="mb-6 space-y-4 overflow-x-auto">
        {/* Status Filters */}
        <div className="flex flex-wrap gap-2 min-w-max sm:min-w-0">
          {["all", "draft", "scheduled", "queued", "sending", "paused", "completed", "failed"].map((status) => (
            <Button
              key={status}
              variant={filters.status === status ? "default" : "outline"}
              size="sm"
              onClick={() => setFilters({ ...filters, status, page: 0 })}
              data-testid={`filter-${status}`}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </Button>
          ))}
        </div>

        {/* Sort Controls */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-gray-700">Sort by:</span>
            <div className="flex gap-2">
              {[
                { key: "updated_at", label: "Last Updated" },
                { key: "created_at", label: "Created" },
                { key: "name", label: "Name" },
                { key: "status", label: "Status" }
              ].map((sort) => (
                <Button
                  key={sort.key}
                  variant={filters.sortBy === sort.key ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilters({ ...filters, sortBy: sort.key })}
                  data-testid={`sort-${sort.key}`}
                >
                  {sort.label}
                </Button>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFilters({ ...filters, sortOrder: filters.sortOrder === "asc" ? "desc" : "asc" })}
              data-testid="sort-order"
            >
              {filters.sortOrder === "asc" ? "↑" : "↓"}
            </Button>
          </div>

          {/* Filter by Folder */}
          {allFolders.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant={selectedFolder ? "default" : "outline"} size="sm" data-testid="folder-jump">
                  <FolderOpen className="h-4 w-4 mr-2" />
                  {selectedFolder || "All Folders"}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => setSelectedFolder(null)}
                  data-testid="folder-all"
                >
                  <Folder className="h-4 w-4 mr-2" />
                  All Folders
                </DropdownMenuItem>
                {allFolders.map((folderName) => (
                  <DropdownMenuItem
                    key={folderName}
                    onClick={() => setSelectedFolder(folderName)}
                    data-testid={`jump-folder-${folderName}`}
                  >
                    <Folder className="h-4 w-4 mr-2" />
                    {folderName}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <div className="space-y-6">
        {campaignsByFolder.sortedFolders.map((folderName) => {
          const campaigns = campaignsByFolder.groups[folderName];
          const isExpanded = folderName === "_root" || expandedFolders.has(folderName);
          
          if (folderName === "_root") {
            return (
              <div key="_root" className="grid gap-4">
                {campaigns.map((campaign: Campaign) => (
                  <Card key={campaign.id} className="hover:shadow-md transition-shadow">
                    <CardHeader>
                      <div className="flex justify-between items-start">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <CardTitle className="text-lg">{campaign.name}</CardTitle>
                            <Badge 
                              variant="outline" 
                              className={getStatusColor(campaign.status)}
                            >
                              {getStatusIcon(campaign.status)}
                              <span className="ml-1">{campaign.status}</span>
                            </Badge>
                          </div>
                          <CardDescription>
                            Created {formatDate(campaign.created_at)}
                            {campaign.send_at && (
                              <span className="ml-2">
                                • Scheduled for {formatDate(new Date(campaign.send_at).toISOString())}
                              </span>
                            )}
                          </CardDescription>
                        </div>
                        <div className="flex gap-2">
                          <Link href={`/campaigns/${campaign.id}`}>
                            <Button variant="ghost" size="sm" data-testid={`button-view-${campaign.id}`}>
                              <BarChart3 className="h-4 w-4" />
                            </Button>
                          </Link>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" data-testid={`button-actions-${campaign.id}`}>
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <Link href={`/campaigns/${campaign.id}/edit`}>
                                <DropdownMenuItem data-testid={`menu-edit-${campaign.id}`}>
                                  <Edit className="h-4 w-4 mr-2" />
                                  Edit Campaign
                                </DropdownMenuItem>
                              </Link>
                              <DropdownMenuItem
                                onClick={() => cloneMutation.mutate(campaign.id)}
                                disabled={cloneMutation.isPending}
                                data-testid={`menu-clone-${campaign.id}`}
                              >
                                <Copy className="h-4 w-4 mr-2" />
                                Clone Campaign
                              </DropdownMenuItem>
                              {campaign.status === "queued" && (
                                <DropdownMenuItem
                                  onClick={() => statusActions.mutate({ campaignId: campaign.id, action: "pause" })}
                                  disabled={statusActions.isPending}
                                  data-testid={`menu-pause-${campaign.id}`}
                                >
                                  <Pause className="h-4 w-4 mr-2" />
                                  Pause
                                </DropdownMenuItem>
                              )}
                              {campaign.status === "paused" && (
                                <DropdownMenuItem
                                  onClick={() => statusActions.mutate({ campaignId: campaign.id, action: "resume" })}
                                  disabled={statusActions.isPending}
                                  data-testid={`menu-resume-${campaign.id}`}
                                >
                                  <Play className="h-4 w-4 mr-2" />
                                  Resume
                                </DropdownMenuItem>
                              )}
                              {campaign.status === "scheduled" && (
                                <DropdownMenuItem
                                  onClick={() => {
                                    if (confirm(`Cancel scheduled campaign "${campaign.name}"? It will be returned to draft status.`)) {
                                      statusActions.mutate({ campaignId: campaign.id, action: "cancel" });
                                    }
                                  }}
                                  disabled={statusActions.isPending}
                                  data-testid={`menu-cancel-${campaign.id}`}
                                  className="text-orange-600 focus:text-orange-600"
                                >
                                  <XCircle className="h-4 w-4 mr-2" />
                                  Cancel Schedule
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                onClick={() => {
                                  if (confirm(`Are you sure you want to delete "${campaign.name}"? This action cannot be undone.`)) {
                                    deleteMutation.mutate(campaign.id);
                                  }
                                }}
                                disabled={deleteMutation.isPending}
                                data-testid={`menu-delete-${campaign.id}`}
                                className="text-red-600 focus:text-red-600"
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Delete Campaign
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
                        <div className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-indigo-500" />
                          <span>
                            <span className="font-medium text-indigo-600">{(campaign as any).recipient_count || 0}</span> recipients
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Mail className="h-4 w-4 text-gray-500" />
                          <span>
                            <span className="font-medium">{campaign.stats.delivered}</span> delivered
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <BarChart3 className="h-4 w-4 text-gray-500" />
                          <span>
                            <span className="font-medium">{campaign.stats.opens}</span> opened
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Calendar className="h-4 w-4 text-gray-500" />
                          <span>
                            <span className="font-medium">{campaign.stats.clicks}</span> clicked
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CheckCircle className="h-4 w-4 text-gray-500" />
                          <span>
                            {campaign.stats.delivered > 0 
                              ? `${Math.round((campaign.stats.opens / campaign.stats.delivered) * 100)}% OR`
                              : "0% OR"
                            }
                          </span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            );
          }
          
          return (
            <div key={folderName} id={`folder-${folderName}`} className="border rounded-lg">
              <button
                className="w-full flex items-center gap-2 p-4 hover:bg-gray-50 transition-colors text-left"
                onClick={() => toggleFolder(folderName)}
              >
                {isExpanded ? (
                  <ChevronDown className="h-5 w-5 text-gray-500" />
                ) : (
                  <ChevronRight className="h-5 w-5 text-gray-500" />
                )}
                <Folder className="h-5 w-5 text-amber-500" />
                <span className="font-medium">{folderName}</span>
                <Badge variant="secondary" className="ml-2">{campaigns.length}</Badge>
              </button>
              
              {isExpanded && (
                <div className="p-4 pt-0 grid gap-4">
                  {campaigns.map((campaign: Campaign) => (
                    <Card key={campaign.id} className="hover:shadow-md transition-shadow">
                      <CardHeader>
                        <div className="flex justify-between items-start">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <CardTitle className="text-lg">{campaign.name}</CardTitle>
                              <Badge 
                                variant="outline" 
                                className={getStatusColor(campaign.status)}
                              >
                                {getStatusIcon(campaign.status)}
                                <span className="ml-1">{campaign.status}</span>
                              </Badge>
                            </div>
                            <CardDescription>
                              Created {formatDate(campaign.created_at)}
                              {campaign.send_at && (
                                <span className="ml-2">
                                  • Scheduled for {formatDate(new Date(campaign.send_at).toISOString())}
                                </span>
                              )}
                            </CardDescription>
                          </div>
                          <div className="flex gap-2">
                            <Link href={`/campaigns/${campaign.id}`}>
                              <Button variant="ghost" size="sm" data-testid={`button-view-${campaign.id}`}>
                                <BarChart3 className="h-4 w-4" />
                              </Button>
                            </Link>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="sm" data-testid={`button-actions-${campaign.id}`}>
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <Link href={`/campaigns/${campaign.id}/edit`}>
                                  <DropdownMenuItem data-testid={`menu-edit-${campaign.id}`}>
                                    <Edit className="h-4 w-4 mr-2" />
                                    Edit Campaign
                                  </DropdownMenuItem>
                                </Link>
                                <DropdownMenuItem
                                  onClick={() => cloneMutation.mutate(campaign.id)}
                                  disabled={cloneMutation.isPending}
                                  data-testid={`menu-clone-${campaign.id}`}
                                >
                                  <Copy className="h-4 w-4 mr-2" />
                                  Clone Campaign
                                </DropdownMenuItem>
                                {campaign.status === "queued" && (
                                  <DropdownMenuItem
                                    onClick={() => statusActions.mutate({ campaignId: campaign.id, action: "pause" })}
                                    disabled={statusActions.isPending}
                                    data-testid={`menu-pause-${campaign.id}`}
                                  >
                                    <Pause className="h-4 w-4 mr-2" />
                                    Pause
                                  </DropdownMenuItem>
                                )}
                                {campaign.status === "paused" && (
                                  <DropdownMenuItem
                                    onClick={() => statusActions.mutate({ campaignId: campaign.id, action: "resume" })}
                                    disabled={statusActions.isPending}
                                    data-testid={`menu-resume-${campaign.id}`}
                                  >
                                    <Play className="h-4 w-4 mr-2" />
                                    Resume
                                  </DropdownMenuItem>
                                )}
                                {campaign.status === "scheduled" && (
                                  <DropdownMenuItem
                                    onClick={() => {
                                      if (confirm(`Cancel scheduled campaign "${campaign.name}"? It will be returned to draft status.`)) {
                                        statusActions.mutate({ campaignId: campaign.id, action: "cancel" });
                                      }
                                    }}
                                    disabled={statusActions.isPending}
                                    data-testid={`menu-cancel-${campaign.id}`}
                                    className="text-orange-600 focus:text-orange-600"
                                  >
                                    <XCircle className="h-4 w-4 mr-2" />
                                    Cancel Schedule
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem
                                  onClick={() => {
                                    if (confirm(`Are you sure you want to delete "${campaign.name}"? This action cannot be undone.`)) {
                                      deleteMutation.mutate(campaign.id);
                                    }
                                  }}
                                  disabled={deleteMutation.isPending}
                                  data-testid={`menu-delete-${campaign.id}`}
                                  className="text-red-600 focus:text-red-600"
                                >
                                  <Trash2 className="h-4 w-4 mr-2" />
                                  Delete Campaign
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
                          <div className="flex items-center gap-2">
                            <Users className="h-4 w-4 text-indigo-500" />
                            <span>
                              <span className="font-medium text-indigo-600">{(campaign as any).recipient_count || 0}</span> recipients
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Mail className="h-4 w-4 text-gray-500" />
                            <span>
                              <span className="font-medium">{campaign.stats.delivered}</span> delivered
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <BarChart3 className="h-4 w-4 text-gray-500" />
                            <span>
                              <span className="font-medium">{campaign.stats.opens}</span> opened
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4 text-gray-500" />
                            <span>
                              <span className="font-medium">{campaign.stats.clicks}</span> clicked
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <CheckCircle className="h-4 w-4 text-gray-500" />
                            <span>
                              {campaign.stats.delivered > 0 
                                ? `${Math.round((campaign.stats.opens / campaign.stats.delivered) * 100)}% OR`
                                : "0% OR"
                              }
                            </span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {campaignList.length === 0 && (
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-8">
              <Mail className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No Campaigns Yet</h3>
              <p className="text-gray-600 mb-4">
                Create your first email campaign to start engaging with your audience
              </p>
              <Link href="/campaigns/new">
                <Button data-testid="button-create-first-campaign">
                  <Plus className="h-4 w-4 mr-2" />
                  Create Campaign
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-6">
          <Button
            variant="outline"
            size="sm"
            disabled={pagination.page === 0}
            onClick={() => setFilters({ ...filters, page: pagination.page - 1 })}
            data-testid="button-prev-page"
          >
            Previous
          </Button>
          <span className="px-4 py-2 text-sm text-gray-600">
            Page {pagination.page + 1} of {pagination.totalPages}
          </span>
          <Button
            variant="outline" 
            size="sm"
            disabled={pagination.page >= pagination.totalPages - 1}
            onClick={() => setFilters({ ...filters, page: pagination.page + 1 })}
            data-testid="button-next-page"
          >
            Next
          </Button>
        </div>
      )}
        </TabsContent>

        <TabsContent value="email-builder">
          <EmailBuilder embedded />
        </TabsContent>
      </Tabs>
    </div>
  );
}