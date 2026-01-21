import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
    dropped: number;
  };
  total_emails: number;
  sent_count: number;
  failed_count: number;
  last_processed_offset: number;
  started_at?: string;
  completed_at?: string;
  created_at: string;
  updated_at: string;
  send_at?: number;
}

interface JobStatus {
  isActive: boolean;
  status: string;
  progress: {
    total: number;
    sent: number;
    failed: number;
    percentage: number;
  };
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

  // Fetch segment information
  const { data: segmentData } = useQuery({
    queryKey: [`/api/segments/${(campaign as any)?.data?.segment_id}`],
    enabled: isValidId && !!(campaign as any)?.data?.segment_id,
  });

  // Poll job status when campaign is actively sending
  const campaignStatus = (campaign as any)?.data?.status;

  // Fetch unsubscribed after count (only for completed/sent campaigns)
  const { data: unsubscribedAfter } = useQuery({
    queryKey: ['/api/campaigns', campaignId, 'unsubscribed-after'],
    queryFn: async () => {
      const response = await fetch(`/api/campaigns/${campaignId}/unsubscribed-after`);
      if (!response.ok) throw new Error('Failed to fetch unsubscribed after count');
      return response.json();
    },
    enabled: isValidId && ['completed', 'sending', 'paused', 'failed'].includes(campaignStatus),
  });
  const { data: jobStatus } = useQuery({
    queryKey: [`/api/campaigns/${campaignId}/job-status`],
    enabled: isValidId && (campaignStatus === 'sending' || campaignStatus === 'queued'),
    refetchInterval: 2000,
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      return apiRequest(`/api/campaigns/${campaignId}/start`, "POST");
    },
    onSuccess: () => {
      toast({ title: "Campaign started successfully" });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}/job-status`] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to start campaign", description: error.message, variant: "destructive" });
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

  // Test email state - persisted in localStorage
  const [showTestDialog, setShowTestDialog] = useState(false);
  const [testEmails, setTestEmails] = useState(() => {
    return localStorage.getItem('campaign_test_emails') || '';
  });

  // Save test emails to localStorage when they change
  useEffect(() => {
    if (testEmails) {
      localStorage.setItem('campaign_test_emails', testEmails);
    }
  }, [testEmails]);

  const testEmailMutation = useMutation({
    mutationFn: async (emails: string[]) => {
      const response = await apiRequest(`/api/campaigns/${campaignId}/test`, "POST", { emails });
      return response.json();
    },
    onSuccess: (response: any) => {
      const results = response.data;
      if (results.failed === 0) {
        toast({ title: `Test email${results.sent > 1 ? 's' : ''} sent successfully`, description: `Sent to ${results.sent} recipient${results.sent > 1 ? 's' : ''}` });
      } else {
        toast({ 
          title: "Some test emails failed", 
          description: `Sent: ${results.sent}, Failed: ${results.failed}`,
          variant: "destructive" 
        });
      }
      setShowTestDialog(false);
    },
    onError: (error: Error) => {
      toast({ title: "Failed to send test emails", description: error.message, variant: "destructive" });
    }
  });

  const handleSendTestEmail = () => {
    const emails = testEmails
      .split(',')
      .map(e => e.trim())
      .filter(e => e.length > 0);
    
    if (emails.length === 0) {
      toast({ title: "Please enter at least one email address", variant: "destructive" });
      return;
    }
    
    testEmailMutation.mutate(emails);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed": return <CheckCircle className="h-5 w-5" />;
      case "failed": return <AlertCircle className="h-5 w-5" />;
      case "sending": case "queued": return <Clock className="h-5 w-5" />;
      case "scheduled": return <Calendar className="h-5 w-5" />;
      default: return <Mail className="h-5 w-5" />;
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
          {(segmentData as any)?.data && (
            <div className="flex items-center gap-2 mt-2">
              <Users className="h-4 w-4 text-blue-500" />
              <span className="text-sm text-blue-600 font-medium">
                Segment: {(segmentData as any).data.name}
              </span>
              <span className="text-xs text-gray-500">
                ({(segmentData as any).data.userCount || 0} users)
              </span>
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            onClick={() => setShowTestDialog(true)}
            data-testid="button-test"
            className="text-blue-500 border-blue-200 hover:bg-blue-50 hover:text-blue-600"
          >
            <Send className="h-4 w-4 mr-2" />
            Test
          </Button>
          {(campaignData.status === "draft" || campaignData.status === "paused" || campaignData.status === "failed") && (
            <Button
              onClick={() => startMutation.mutate()}
              disabled={startMutation.isPending}
              data-testid="button-start"
            >
              <Play className="h-4 w-4 mr-2" />
              {startMutation.isPending ? "Starting..." : campaignData.status === "paused" ? "Resume" : "Start Campaign"}
            </Button>
          )}

          {(campaignData.status === "sending" || campaignData.status === "queued") && (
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

      {/* Job Progress - Show when campaign is actively running */}
      {(campaignData.status === "sending" || campaignData.status === "queued") && (
        <Card className="mb-8 border-blue-200 bg-blue-50">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-blue-600 animate-pulse" />
                <span className="font-semibold text-blue-800">Campaign Sending in Progress</span>
              </div>
              <Badge variant="outline" className="bg-blue-100 text-blue-700 border-blue-300">
                {(jobStatus as any)?.data?.progress?.percentage || 0}% Complete
              </Badge>
            </div>
            <Progress 
              value={(jobStatus as any)?.data?.progress?.percentage || 0} 
              className="h-3 mb-4"
            />
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <span className="text-gray-600">Total Emails:</span>
                <span className="ml-2 font-semibold">{(jobStatus as any)?.data?.progress?.total || campaignData.total_emails || 0}</span>
              </div>
              <div>
                <span className="text-green-600">Sent:</span>
                <span className="ml-2 font-semibold text-green-700">{(jobStatus as any)?.data?.progress?.sent || campaignData.sent_count || 0}</span>
              </div>
              <div>
                <span className="text-red-600">Failed:</span>
                <span className="ml-2 font-semibold text-red-700">{(jobStatus as any)?.data?.progress?.failed || campaignData.failed_count || 0}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Stats Overview */}
      <TooltipProvider>
        <div className="grid grid-cols-2 md:grid-cols-7 gap-4 mb-8">
          <Tooltip>
            <TooltipTrigger asChild>
              <Card className="cursor-help hover:shadow-md transition-shadow">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-indigo-600">{(campaignData as any).recipient_count || 0}</div>
                  <p className="text-xs text-gray-600 uppercase">Total Recipients</p>
                </CardContent>
              </Card>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <p>The number of users in the segment when this campaign was sent. This count is frozen at send time and won't change if users leave the segment later.</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Card className="cursor-help hover:shadow-md transition-shadow">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-blue-600">{campaignData.stats.processed}</div>
                  <p className="text-xs text-gray-600 uppercase">Processed</p>
                </CardContent>
              </Card>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <p>Emails successfully accepted by SendGrid's servers and queued for delivery. A small difference from Total Recipients may indicate duplicate emails or validation errors.</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Card className="cursor-help hover:shadow-md transition-shadow">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-green-600">{campaignData.stats.delivered}</div>
                  <p className="text-xs text-gray-600 uppercase">Delivered</p>
                </CardContent>
              </Card>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <p>Emails successfully delivered to the recipient's mailbox. The recipient's email server accepted the message.</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Card className="cursor-help hover:shadow-md transition-shadow">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-purple-600">{campaignData.stats.opens}</div>
                  <p className="text-xs text-gray-600 uppercase">Opens</p>
                </CardContent>
              </Card>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <p>Total number of times emails were opened. This includes multiple opens by the same recipient. Check unique opens in the metrics below for distinct users.</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Card className="cursor-help hover:shadow-md transition-shadow">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-orange-600">{campaignData.stats.clicks}</div>
                  <p className="text-xs text-gray-600 uppercase">Clicks</p>
                </CardContent>
              </Card>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <p>Total number of link clicks in the email. Includes multiple clicks by the same recipient. Check unique clicks in the metrics below for distinct users.</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Card className="cursor-help hover:shadow-md transition-shadow">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-red-600">{campaignData.stats.bounces}</div>
                  <p className="text-xs text-gray-600 uppercase">Bounces</p>
                </CardContent>
              </Card>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <p>Emails that couldn't be delivered. This includes hard bounces (invalid email addresses) and soft bounces (temporary issues like full mailboxes).</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Card className="cursor-help hover:shadow-md transition-shadow">
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-orange-600">{(unsubscribedAfter as any)?.data?.count ?? '-'}</div>
                  <p className="text-xs text-gray-600 uppercase">Unsubscribed After</p>
                </CardContent>
              </Card>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <p>Recipients from this campaign who opted out of future emails after the campaign was sent. Tracks the impact of this campaign on unsubscribes.</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </TooltipProvider>

      {/* Metrics */}
      {metricsData && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Card>
            <CardContent className="pt-6">
              <div className="text-2xl font-bold">{metricsData.open_rate.toFixed(1)}%</div>
              <p className="text-xs text-gray-600 uppercase">Open Rate</p>
              <Progress value={metricsData.open_rate} className="mt-2" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-2xl font-bold">{metricsData.ctr.toFixed(1)}%</div>
              <p className="text-xs text-gray-600 uppercase">Click Rate</p>
              <Progress value={metricsData.ctr} className="mt-2" />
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
                {campaignData.stats.opens > 0 
                  ? ((campaignData.stats.clicks / campaignData.stats.opens) * 100).toFixed(1)
                  : '0.0'
                }%
              </div>
              <p className="text-xs text-gray-600 uppercase">Click-to-Open Rate</p>
              <Progress 
                value={campaignData.stats.opens > 0 
                  ? (campaignData.stats.clicks / campaignData.stats.opens) * 100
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

      {/* Test Email Dialog */}
      <Dialog open={showTestDialog} onOpenChange={setShowTestDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send Test Email</DialogTitle>
            <DialogDescription>
              Enter email addresses to send a test version of this campaign. 
              Separate multiple addresses with commas. Your addresses will be saved for next time.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="test-emails">Email Addresses</Label>
              <Textarea
                id="test-emails"
                placeholder="email1@example.com, email2@example.com"
                value={testEmails}
                onChange={(e) => setTestEmails(e.target.value)}
                rows={3}
              />
              <p className="text-xs text-gray-500">
                Template variables will use fallback values in test emails.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowTestDialog(false)}>
              Cancel
            </Button>
            <Button 
              onClick={handleSendTestEmail}
              disabled={testEmailMutation.isPending}
            >
              <Send className="h-4 w-4 mr-2" />
              {testEmailMutation.isPending ? "Sending..." : "Send Test"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}