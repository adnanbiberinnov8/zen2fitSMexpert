/**
 * Token Usage Dashboard Component
 *
 * Displays AI agent usage metrics:
 * - Summary cards (tokens, cost, CDP tokens, requests)
 * - Usage breakdown by agent
 * - Daily usage chart
 * - Export functionality
 */

import { useState } from "react";
import {
  Coins,
  Activity,
  BarChart3,
  Download,
  Calendar,
  Mail,
  Send,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";

interface EmailStats {
  totalEmailsSent: number;
  campaignEmails: number;
  workflowEmails: number;
  campaignCount: number;
  workflowCount: number;
  emailCdpTokens: number;
  rate: string;
}

interface UsageSummary {
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalCostCents: number;
  totalCdpTokens: number;
  avgLatencyMs: number;
  totalCostFormatted: string;
  avgLatencyFormatted: string;
  cdpTokenExplanation: string;
  // Email stats
  emailStats?: EmailStats;
  totalCdpTokensCombined?: number;
  aiCdpTokens?: number;
}

interface AgentUsage {
  agentId: string;
  requests: number;
  totalTokens: number;
  totalCostCents: number;
  totalCdpTokens: number;
  avgLatencyMs: number;
  totalCostFormatted: string;
  avgLatencyFormatted: string;
}

interface DailyUsage {
  date: string;
  requests: number;
  totalTokens: number;
  totalCostCents: number;
  totalCdpTokens: number;
  totalCostFormatted: string;
}

export function TokenUsageDashboard() {
  const [period, setPeriod] = useState("last30days");

  // Fetch usage summary
  const { data: summaryData, isLoading: summaryLoading } = useQuery<{
    success: boolean;
    data: UsageSummary;
  }>({
    queryKey: ["/api/agent-usage/summary", period],
    queryFn: async () => {
      const res = await fetch(`/api/agent-usage/summary?period=${period}`);
      return res.json();
    },
  });

  // Fetch usage by agent
  const { data: byAgentData, isLoading: byAgentLoading } = useQuery<{
    success: boolean;
    data: AgentUsage[];
  }>({
    queryKey: ["/api/agent-usage/by-agent", period],
    queryFn: async () => {
      const res = await fetch(`/api/agent-usage/by-agent?period=${period}`);
      return res.json();
    },
  });

  // Fetch daily usage
  const { data: dailyData, isLoading: dailyLoading } = useQuery<{
    success: boolean;
    data: DailyUsage[];
  }>({
    queryKey: ["/api/agent-usage/daily", period],
    queryFn: async () => {
      const res = await fetch(`/api/agent-usage/daily?period=${period}`);
      return res.json();
    },
  });

  const summary = summaryData?.data;
  const byAgent = byAgentData?.data || [];
  const daily = dailyData?.data || [];

  // Calculate max for bar chart scaling
  const maxTokens = Math.max(...byAgent.map((a) => a.totalTokens), 1);

  const handleExport = async () => {
    window.open(`/api/agent-usage/export?period=${period}`, "_blank");
  };

  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(2)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toLocaleString();
  };

  return (
    <div className="space-y-6">
      {/* Period Selector and Export */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="last7days">Last 7 Days</SelectItem>
              <SelectItem value="last30days">Last 30 Days</SelectItem>
              <SelectItem value="last90days">Last 90 Days</SelectItem>
              <SelectItem value="thisMonth">This Month</SelectItem>
              <SelectItem value="lastMonth">Last Month</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" size="sm" onClick={handleExport}>
          <Download className="h-4 w-4 mr-2" />
          Export CSV
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* AI Requests */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">AI Requests</p>
                {summaryLoading ? (
                  <Skeleton className="h-8 w-20 mt-1" />
                ) : (
                  <p className="text-2xl font-bold">
                    {formatNumber(summary?.totalRequests || 0)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  {formatNumber(summary?.totalTokens || 0)} tokens
                </p>
              </div>
              <div className="p-3 bg-blue-100 dark:bg-blue-900 rounded-lg">
                <Activity className="h-6 w-6 text-blue-600 dark:text-blue-300" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Emails Sent */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Emails Sent</p>
                {summaryLoading ? (
                  <Skeleton className="h-8 w-24 mt-1" />
                ) : (
                  <p className="text-2xl font-bold">
                    {formatNumber(summary?.emailStats?.totalEmailsSent || 0)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  {formatNumber(summary?.emailStats?.campaignEmails || 0)} campaigns / {formatNumber(summary?.emailStats?.workflowEmails || 0)} workflows
                </p>
              </div>
              <div className="p-3 bg-green-100 dark:bg-green-900 rounded-lg">
                <Mail className="h-6 w-6 text-green-600 dark:text-green-300" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Email CDP Tokens */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Email Tokens</p>
                {summaryLoading ? (
                  <Skeleton className="h-8 w-16 mt-1" />
                ) : (
                  <p className="text-2xl font-bold text-purple-600">
                    {(summary?.emailStats?.emailCdpTokens || 0).toFixed(2)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  5 CDP per 1,000 emails
                </p>
              </div>
              <div className="p-3 bg-purple-100 dark:bg-purple-900 rounded-lg">
                <Send className="h-6 w-6 text-purple-600 dark:text-purple-300" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Total CDP Tokens */}
        <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/20">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total CDP Tokens</p>
                {summaryLoading ? (
                  <Skeleton className="h-8 w-16 mt-1" />
                ) : (
                  <p className="text-2xl font-bold text-amber-600">
                    {(summary?.totalCdpTokensCombined || summary?.totalCdpTokens || 0).toFixed(2)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  {(summary?.aiCdpTokens || summary?.totalCdpTokens || 0).toFixed(2)} AI + {(summary?.emailStats?.emailCdpTokens || 0).toFixed(2)} Email
                </p>
              </div>
              <div className="p-3 bg-amber-100 dark:bg-amber-900 rounded-lg">
                <Coins className="h-6 w-6 text-amber-600 dark:text-amber-300" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Usage by Agent */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Usage by Agent</CardTitle>
        </CardHeader>
        <CardContent>
          {byAgentLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : byAgent.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              No usage data for this period
            </p>
          ) : (
            <div className="space-y-4">
              {byAgent.map((agent) => (
                <div key={agent.agentId} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{agent.agentId}</span>
                      <Badge variant="secondary" className="text-xs">
                        {agent.requests} requests
                      </Badge>
                    </div>
                    <div className="flex items-center gap-4 text-muted-foreground">
                      <span>{formatNumber(agent.totalTokens)} tokens</span>
                      <span className="text-amber-600 font-medium">{agent.totalCdpTokens.toFixed(2)} CDP</span>
                      <span>{agent.avgLatencyFormatted}</span>
                    </div>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all"
                      style={{
                        width: `${(agent.totalTokens / maxTokens) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Daily Usage Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Daily Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          {dailyLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : daily.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              No daily data for this period
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 font-medium">Date</th>
                    <th className="text-right py-2 font-medium">Requests</th>
                    <th className="text-right py-2 font-medium">Tokens</th>
                    <th className="text-right py-2 font-medium">CDP Tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {daily.slice(0, 14).map((day) => (
                    <tr key={day.date} className="border-b">
                      <td className="py-2">{day.date}</td>
                      <td className="py-2 text-right">{day.requests}</td>
                      <td className="py-2 text-right">
                        {formatNumber(day.totalTokens)}
                      </td>
                      <td className="py-2 text-right text-amber-600 font-medium">
                        {day.totalCdpTokens.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {daily.length > 14 && (
                <p className="text-sm text-muted-foreground text-center mt-4">
                  Showing first 14 days. Export CSV for full data.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Average Metrics */}
      {summary && (summary.totalRequests > 0 || (summary.emailStats?.totalEmailsSent || 0) > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Usage Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold">
                  {summary.totalRequests > 0 ? Math.round(summary.totalTokens / summary.totalRequests) : 0}
                </p>
                <p className="text-sm text-muted-foreground">Tokens/AI Request</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{summary.avgLatencyFormatted || '0ms'}</p>
                <p className="text-sm text-muted-foreground">Avg AI Latency</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-blue-600">
                  {summary.totalRequests > 0 ? (summary.totalCdpTokens / summary.totalRequests).toFixed(3) : '0'}
                </p>
                <p className="text-sm text-muted-foreground">CDP/AI Request</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-purple-600">
                  {(summary.emailStats?.totalEmailsSent || 0) > 0
                    ? ((summary.emailStats?.emailCdpTokens || 0) / (summary.emailStats?.totalEmailsSent || 1) * 1000).toFixed(2)
                    : '5.00'}
                </p>
                <p className="text-sm text-muted-foreground">CDP/1K Emails</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
