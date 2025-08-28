import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { 
  ArrowLeft,
  Mail,
  Users,
  BarChart3,
  Play,
  Pause,
  Copy,
  Calendar,
  CheckCircle,
  AlertCircle,
  Clock,
  Download,
  Send,
  Edit,
  Trash2
} from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface Campaign {
  _id: string;
  name: string;
  slug: string;
  segment_id: string;
  sendgrid_template_id: string;
  from_email: string;
  from_name: string;
  status: "draft" | "queued" | "sending" | "paused" | "completed" | "failed";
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

interface CampaignMetrics {
  open_rate: number;
  unique_open_rate: number;
  ctr: number;
  unique_ctr: number;
  bounce_rate: number;
}

export default function CampaignDetails() {
  const params = useParams();
  const rawCampaignId = params?.id;
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // Validate campaign ID more strictly
  const isValidId = rawCampaignId && 
                   typeof rawCampaignId === 'string' && 
                   rawCampaignId !== '[object Object]' &&
                   rawCampaignId !== 'undefined' &&
                   rawCampaignId !== 'null' &&
                   rawCampaignId.length >= 5 &&
                   !rawCampaignId.includes('object') &&
                   !rawCampaignId.includes('[') &&
                   !rawCampaignId.includes(']');

  const campaignId = isValidId ? rawCampaignId : null;

  // Don't render if campaign ID is invalid
  if (!isValidId) {
    return (
      <div className="container mx-auto p-6">
        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">Invalid Campaign ID</h3>
              <p className="text-gray-600 mb-4">
                The campaign ID in the URL is not valid: "{rawCampaignId || 'undefined'}"
              </p>
              <Link href="/campaigns">
                <Button>Back to Campaigns</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { data: campaign, isLoading, error } = useQuery({
    queryKey: [`/api/campaigns/${campaignId}`],
    enabled: isValidId,
  });

  const { data: metrics } = useQuery({
    queryKey: [`/api/campaigns/${campaignId}/report`],
    enabled: isValidId,
  });

  const queueMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/campaigns/${campaignId}/queue`, "POST");
    },
    onSuccess: () => {
      toast({ title: "Campaign queued successfully" });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}`] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to queue campaign", description: error.message, variant: "destructive" });
    }
  });

  const pauseMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/campaigns/${campaignId}/pause`, "POST");
    },
    onSuccess: () => {
      toast({ title: "Campaign paused successfully" });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}`] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to pause campaign", description: error.message, variant: "destructive" });
    }
  });

  const resumeMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/campaigns/${campaignId}/resume`, "POST");
    },
    onSuccess: () => {
      toast({ title: "Campaign resumed successfully" });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}`] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to resume campaign", description: error.message, variant: "destructive" });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/campaigns/${campaignId}`, "DELETE");
    },
    onSuccess: () => {
      toast({ title: "Campaign deleted successfully" });
      setLocation("/campaigns");
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete campaign", description: error.message, variant: "destructive" });
    }
  });

  const materializeMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/campaigns/${campaignId}/materialize`, "POST");
    },
    onSuccess: (response) => {
      const data = response.json ? response.json() : response;
      toast({ 
        title: "Recipients materialized successfully",
        description: `${(data as any)?.count || 'Recipients'} recipients ready for sending`
      });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}`] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to materialize recipients", description: error.message, variant: "destructive" });
    }
  });

  const simulateEventsMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/campaigns/${campaignId}/simulate-events`, "POST");
    },
    onSuccess: () => {
      toast({ title: "Email events simulated successfully" });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}/report`] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to simulate events", description: error.message, variant: "destructive" });
    }
  });

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed": return <CheckCircle className="h-5 w-5" />;
      case "failed": return <AlertCircle className="h-5 w-5" />;
      case "sending": case "queued": return <Clock className="h-5 w-5" />;
      default: return <Mail className="h-5 w-5" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed": return "bg-green-500/10 text-green-700 border-green-500/20";
      case "failed": return "bg-red-500/10 text-red-700 border-red-500/20";
      case "sending": return "bg-blue-500/10 text-blue-700 border-blue-500/20";
      case "queued": return "bg-yellow-500/10 text-yellow-700 border-yellow-500/20";
      case "paused": return "bg-orange-500/10 text-orange-700 border-orange-500/20";
      default: return "bg-gray-500/10 text-gray-700 border-gray-500/20";
    }
  };

  if (isLoading) {
    return (
      <div className="container mx-auto p-6">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-gray-200 rounded w-1/3"></div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-32 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="container mx-auto p-6">
        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">Campaign Not Found</h3>
              <p className="text-gray-600 mb-4">The requested campaign could not be found.</p>
              <Link href="/campaigns">
                <Button>Back to Campaigns</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const campaignData = (campaign as any).data as Campaign;
  const metricsData = (metrics as any)?.data?.metrics as CampaignMetrics | undefined;

  return (
    <div className="container mx-auto p-6 max-w-6xl">
      <div className="flex items-center gap-4 mb-6">
        <Link href="/campaigns">
          <Button variant="ghost" size="sm" data-testid="button-back">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold">{campaignData.name}</h1>
            <Badge variant="outline" className={getStatusColor(campaignData.status)}>
              {getStatusIcon(campaignData.status)}
              <span className="ml-1">{campaignData.status}</span>
            </Badge>
          </div>
          <p className="text-gray-600">
            Created {new Date(campaignData.created_at).toLocaleDateString()}
            {campaignData.send_at && (
              <span className="ml-2">
                • Scheduled for {new Date(campaignData.send_at).toLocaleString()}
              </span>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {campaignData.status === "draft" && (
            <>
              <Button
                variant="outline"
                onClick={() => materializeMutation.mutate()}
                disabled={materializeMutation.isPending}
                data-testid="button-materialize"
              >
                <Users className="h-4 w-4 mr-2" />
                {materializeMutation.isPending ? "Materializing..." : "Materialize Recipients"}
              </Button>
              <Button
                onClick={() => queueMutation.mutate()}
                disabled={queueMutation.isPending}
                data-testid="button-queue"
              >
                <Send className="h-4 w-4 mr-2" />
                Queue Campaign
              </Button>
            </>
          )}
          {(campaignData.status === "completed" || campaignData.status === "sending") && (
            <Button
              variant="outline"
              onClick={() => simulateEventsMutation.mutate()}
              disabled={simulateEventsMutation.isPending}
              data-testid="button-simulate-events"
            >
              <BarChart3 className="h-4 w-4 mr-2" />
              {simulateEventsMutation.isPending ? "Simulating..." : "Simulate Email Events"}
            </Button>
          )}
          {campaignData.status === "queued" && (
            <Button
              variant="outline"
              onClick={() => pauseMutation.mutate()}
              disabled={pauseMutation.isPending}
              data-testid="button-pause"
            >
              <Pause className="h-4 w-4 mr-2" />
              Pause
            </Button>
          )}
          {campaignData.status === "paused" && (
            <Button
              onClick={() => resumeMutation.mutate()}
              disabled={resumeMutation.isPending}
              data-testid="button-resume"
            >
              <Play className="h-4 w-4 mr-2" />
              Resume
            </Button>
          )}
          <Button variant="outline" data-testid="button-export">
            <Download className="h-4 w-4 mr-2" />
            Export Report
          </Button>
          <Link href={`/campaigns/${campaignId}/edit`}>
            <Button variant="outline" data-testid="button-edit">
              <Edit className="h-4 w-4 mr-2" />
              Edit
            </Button>
          </Link>
          <Button 
            variant="outline" 
            onClick={() => {
              if (confirm('Are you sure you want to delete this campaign? This action cannot be undone.')) {
                deleteMutation.mutate();
              }
            }}
            disabled={deleteMutation.isPending}
            data-testid="button-delete"
            className="text-red-600 hover:text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4 mr-2" />
            Delete
          </Button>
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mb-8">
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-indigo-600">{(campaignData as any).recipient_count || 0}</div>
            <p className="text-xs text-gray-600 uppercase">Total Recipients</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-blue-600">{campaignData.stats.processed}</div>
            <p className="text-xs text-gray-600 uppercase">Processed</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-green-600">{campaignData.stats.delivered}</div>
            <p className="text-xs text-gray-600 uppercase">Delivered</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-purple-600">{campaignData.stats.unique_opens}</div>
            <p className="text-xs text-gray-600 uppercase">Unique Opens</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-orange-600">{campaignData.stats.unique_clicks}</div>
            <p className="text-xs text-gray-600 uppercase">Unique Clicks</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-red-600">{campaignData.stats.bounces}</div>
            <p className="text-xs text-gray-600 uppercase">Bounces</p>
          </CardContent>
        </Card>
      </div>

      {/* Metrics */}
      {metricsData && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Card>
            <CardContent className="pt-6">
              <div className="text-2xl font-bold">{metricsData.unique_open_rate.toFixed(1)}%</div>
              <p className="text-xs text-gray-600 uppercase">Open Rate</p>
              <Progress value={metricsData.unique_open_rate} className="mt-2" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-2xl font-bold">{metricsData.unique_ctr.toFixed(1)}%</div>
              <p className="text-xs text-gray-600 uppercase">Click Rate</p>
              <Progress value={metricsData.unique_ctr} className="mt-2" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-2xl font-bold">{metricsData.bounce_rate.toFixed(1)}%</div>
              <p className="text-xs text-gray-600 uppercase">Bounce Rate</p>
              <Progress value={metricsData.bounce_rate} className="mt-2" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-2xl font-bold">
                {campaignData.stats.delivered > 0 
                  ? ((campaignData.stats.unique_clicks / campaignData.stats.unique_opens) * 100).toFixed(1)
                  : '0.0'
                }%
              </div>
              <p className="text-xs text-gray-600 uppercase">Click-to-Open Rate</p>
              <Progress 
                value={campaignData.stats.delivered > 0 
                  ? (campaignData.stats.unique_clicks / campaignData.stats.unique_opens) * 100
                  : 0
                } 
                className="mt-2" 
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Campaign Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Campaign Configuration</CardTitle>
            <CardDescription>Settings and template information</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-medium text-gray-600">Template ID</Label>
                <p className="font-mono text-sm">{campaignData.sendgrid_template_id}</p>
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-600">Segment ID</Label>
                <p className="font-mono text-sm">{campaignData.segment_id}</p>
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-600">From Email</Label>
                <p className="text-sm">{campaignData.from_email}</p>
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-600">From Name</Label>
                <p className="text-sm">{campaignData.from_name}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Performance Summary</CardTitle>
            <CardDescription>Key metrics and engagement rates</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-sm text-gray-600">Total Engagement</span>
                <span className="font-semibold">
                  {campaignData.stats.unique_opens + campaignData.stats.unique_clicks}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm text-gray-600">Delivery Success</span>
                <span className="font-semibold">
                  {campaignData.stats.processed > 0 
                    ? ((campaignData.stats.delivered / campaignData.stats.processed) * 100).toFixed(1)
                    : '0.0'
                  }%
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm text-gray-600">Spam/Blocks</span>
                <span className="font-semibold">
                  {campaignData.stats.spam + campaignData.stats.blocks}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Label({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={className}>{children}</div>;
}