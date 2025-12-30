import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  Users,
  RefreshCw,
  Calendar,
  Loader2,
  BarChart3,
  ArrowUpRight,
  ArrowDownRight,
  Camera,
} from "lucide-react";

type Granularity = "daily" | "weekly" | "monthly" | "yearly";
type Range = "7d" | "30d" | "90d" | "1y" | "2y";

interface AggregatedData {
  date: string;
  total: number;
  loyalty: number;
  newsletter: number;
  unknown: number;
  entered: number;
  exited: number;
}

interface SegmentHistorySummary {
  totalGrowth: number;
  averageCount: number;
  maxCount: number;
  minCount: number;
}

interface SegmentHistory {
  segmentId: string;
  segmentName: string;
  data: AggregatedData[];
  summary: SegmentHistorySummary;
}

interface HistoryOverview {
  segments: SegmentHistory[];
  totalUsers: AggregatedData[];
  range: string;
  granularity: string;
}

const rangeOptions: { value: Range; label: string }[] = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "1y", label: "1 Year" },
  { value: "2y", label: "2 Years" },
];

const COLORS = [
  "#8b5cf6",
  "#06b6d4",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#6366f1",
  "#84cc16",
];

export default function CustomersDashboard() {
  const { toast } = useToast();
  const [range, setRange] = useState<Range>("30d");
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);

  const { data: historyData, isLoading: historyLoading } = useQuery<{ success: boolean; data: HistoryOverview }>({
    queryKey: ["/api/segments/history/overview", range, granularity],
  });

  const { data: segmentsData } = useQuery<{ success: boolean; data: any[] }>({
    queryKey: ["/api/segments"],
  });

  const snapshotMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("/api/segments/history/snapshot", "POST", {});
    },
    onSuccess: (data: any) => {
      toast({
        title: "Snapshot recorded",
        description: data?.data?.message || "Segment snapshots captured successfully",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/segments/history/overview"] });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to record snapshot",
        variant: "destructive",
      });
    },
  });

  const overview = historyData?.data;
  const segments = segmentsData?.data || [];

  const totalUsersData = overview?.totalUsers || [];
  const segmentHistories = overview?.segments || [];

  const latestTotal = totalUsersData.length > 0 ? totalUsersData[totalUsersData.length - 1] : null;
  const firstTotal = totalUsersData.length > 0 ? totalUsersData[0] : null;
  const totalGrowth = latestTotal && firstTotal ? latestTotal.total - firstTotal.total : 0;
  const growthPercentage = firstTotal && firstTotal.total > 0 
    ? ((totalGrowth / firstTotal.total) * 100).toFixed(1)
    : "0";

  const selectedSegmentHistory = selectedSegmentId 
    ? segmentHistories.find(s => s.segmentId === selectedSegmentId)
    : null;

  const formatDate = (dateStr: string) => {
    if (dateStr.includes("W")) {
      return dateStr;
    }
    if (dateStr.length === 7) {
      const [year, month] = dateStr.split("-");
      return `${month}/${year.slice(2)}`;
    }
    if (dateStr.length === 4) {
      return dateStr;
    }
    const date = new Date(dateStr);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  };

  return (
    <div className="px-4 sm:px-6 py-4 sm:py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="h-7 w-7 text-purple-600" />
            Customers Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track segment changes and customer growth over time
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => snapshotMutation.mutate()}
            disabled={snapshotMutation.isPending}
            data-testid="button-take-snapshot"
          >
            {snapshotMutation.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Camera className="h-4 w-4 mr-2" />
            )}
            Take Snapshot
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/segments/history/overview"] })}
            data-testid="button-refresh"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-4">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <Select value={range} onValueChange={(v) => setRange(v as Range)}>
            <SelectTrigger className="w-[130px]" data-testid="select-range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {rangeOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Tabs value={granularity} onValueChange={(v) => setGranularity(v as Granularity)}>
          <TabsList>
            <TabsTrigger value="daily" data-testid="tab-daily">Daily</TabsTrigger>
            <TabsTrigger value="weekly" data-testid="tab-weekly">Weekly</TabsTrigger>
            <TabsTrigger value="monthly" data-testid="tab-monthly">Monthly</TabsTrigger>
            <TabsTrigger value="yearly" data-testid="tab-yearly">Yearly</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Current Total
            </CardTitle>
          </CardHeader>
          <CardContent>
            {historyLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold" data-testid="text-current-total">
                  {latestTotal?.total?.toLocaleString() || 0}
                </span>
                <Users className="h-5 w-5 text-muted-foreground" />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Growth ({range})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {historyLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className="flex items-center gap-2">
                <span className={`text-2xl font-bold ${totalGrowth >= 0 ? "text-green-600" : "text-red-600"}`} data-testid="text-growth">
                  {totalGrowth >= 0 ? "+" : ""}{totalGrowth.toLocaleString()}
                </span>
                {totalGrowth >= 0 ? (
                  <ArrowUpRight className="h-5 w-5 text-green-600" />
                ) : (
                  <ArrowDownRight className="h-5 w-5 text-red-600" />
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-1">
              {growthPercentage}% change
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Loyalty Users
            </CardTitle>
          </CardHeader>
          <CardContent>
            {historyLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <span className="text-2xl font-bold text-purple-600" data-testid="text-loyalty">
                {latestTotal?.loyalty?.toLocaleString() || 0}
              </span>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Newsletter Users
            </CardTitle>
          </CardHeader>
          <CardContent>
            {historyLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <span className="text-2xl font-bold text-cyan-600" data-testid="text-newsletter">
                {latestTotal?.newsletter?.toLocaleString() || 0}
              </span>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-purple-600" />
            Total Users Over Time
          </CardTitle>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div className="h-[300px] flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
            </div>
          ) : totalUsersData.length === 0 ? (
            <div className="h-[300px] flex flex-col items-center justify-center text-muted-foreground">
              <BarChart3 className="h-12 w-12 mb-4 opacity-50" />
              <p>No historical data available</p>
              <p className="text-sm">Click "Take Snapshot" to start recording segment history</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={totalUsersData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis 
                  dataKey="date" 
                  tickFormatter={formatDate}
                  tick={{ fontSize: 12 }}
                />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip 
                  labelFormatter={(label) => `Date: ${label}`}
                  formatter={(value: number, name: string) => [value.toLocaleString(), name]}
                />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="loyalty"
                  name="Loyalty"
                  stackId="1"
                  stroke="#8b5cf6"
                  fill="#8b5cf6"
                  fillOpacity={0.6}
                />
                <Area
                  type="monotone"
                  dataKey="newsletter"
                  name="Newsletter"
                  stackId="1"
                  stroke="#06b6d4"
                  fill="#06b6d4"
                  fillOpacity={0.6}
                />
                <Area
                  type="monotone"
                  dataKey="unknown"
                  name="Unknown"
                  stackId="1"
                  stroke="#94a3b8"
                  fill="#94a3b8"
                  fillOpacity={0.6}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-green-600" />
            Entered vs Exited Users
          </CardTitle>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div className="h-[250px] flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
            </div>
          ) : totalUsersData.length === 0 ? (
            <div className="h-[250px] flex items-center justify-center text-muted-foreground">
              <p>No data available</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={totalUsersData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis 
                  dataKey="date" 
                  tickFormatter={formatDate}
                  tick={{ fontSize: 12 }}
                />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip 
                  labelFormatter={(label) => `Date: ${label}`}
                  formatter={(value: number, name: string) => [value.toLocaleString(), name]}
                />
                <Legend />
                <Bar dataKey="entered" name="Entered" fill="#10b981" />
                <Bar dataKey="exited" name="Exited" fill="#ef4444" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-purple-600" />
              Segment Trends
            </CardTitle>
            <Select 
              value={selectedSegmentId || "all"} 
              onValueChange={(v) => setSelectedSegmentId(v === "all" ? null : v)}
            >
              <SelectTrigger className="w-[200px]" data-testid="select-segment">
                <SelectValue placeholder="Select segment" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Segments</SelectItem>
                {segments.map((seg: any) => (
                  <SelectItem key={seg._id} value={seg._id}>
                    {seg.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div className="h-[300px] flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
            </div>
          ) : segmentHistories.length === 0 ? (
            <div className="h-[300px] flex flex-col items-center justify-center text-muted-foreground">
              <BarChart3 className="h-12 w-12 mb-4 opacity-50" />
              <p>No segment history available</p>
            </div>
          ) : selectedSegmentHistory ? (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <Badge variant="outline">{selectedSegmentHistory.segmentName}</Badge>
                <div className="flex items-center gap-4 text-sm text-muted-foreground">
                  <span>Growth: <span className={selectedSegmentHistory.summary.totalGrowth >= 0 ? "text-green-600" : "text-red-600"}>
                    {selectedSegmentHistory.summary.totalGrowth >= 0 ? "+" : ""}{selectedSegmentHistory.summary.totalGrowth}
                  </span></span>
                  <span>Avg: {selectedSegmentHistory.summary.averageCount}</span>
                  <span>Max: {selectedSegmentHistory.summary.maxCount}</span>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={selectedSegmentHistory.data}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis 
                    dataKey="date" 
                    tickFormatter={formatDate}
                    tick={{ fontSize: 12 }}
                  />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip 
                    labelFormatter={(label) => `Date: ${label}`}
                    formatter={(value: number) => [value.toLocaleString(), "Users"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="total"
                    name="Total"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis 
                  dataKey="date"
                  tickFormatter={formatDate}
                  tick={{ fontSize: 12 }}
                  allowDuplicatedCategory={false}
                />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip 
                  labelFormatter={(label) => `Date: ${label}`}
                  formatter={(value: number, name: string) => [value.toLocaleString(), name]}
                />
                <Legend />
                {segmentHistories.slice(0, 8).map((segHist, index) => (
                  <Line
                    key={segHist.segmentId}
                    data={segHist.data}
                    type="monotone"
                    dataKey="total"
                    name={segHist.segmentName}
                    stroke={COLORS[index % COLORS.length]}
                    strokeWidth={2}
                    dot={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Segment Summary</CardTitle>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : segmentHistories.length === 0 ? (
            <p className="text-muted-foreground text-center py-4">No segment data available</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-3 px-2 font-medium">Segment</th>
                    <th className="text-right py-3 px-2 font-medium">Current</th>
                    <th className="text-right py-3 px-2 font-medium">Growth</th>
                    <th className="text-right py-3 px-2 font-medium">Average</th>
                    <th className="text-right py-3 px-2 font-medium">Max</th>
                    <th className="text-right py-3 px-2 font-medium">Min</th>
                  </tr>
                </thead>
                <tbody>
                  {segmentHistories.map((segHist) => {
                    const latestData = segHist.data.length > 0 
                      ? segHist.data[segHist.data.length - 1] 
                      : null;
                    return (
                      <tr 
                        key={segHist.segmentId} 
                        className="border-b hover:bg-muted/50 cursor-pointer"
                        onClick={() => setSelectedSegmentId(segHist.segmentId)}
                        data-testid={`row-segment-${segHist.segmentId}`}
                      >
                        <td className="py-3 px-2">
                          <span className="font-medium">{segHist.segmentName}</span>
                        </td>
                        <td className="text-right py-3 px-2">
                          {latestData?.total?.toLocaleString() || 0}
                        </td>
                        <td className="text-right py-3 px-2">
                          <span className={segHist.summary.totalGrowth >= 0 ? "text-green-600" : "text-red-600"}>
                            {segHist.summary.totalGrowth >= 0 ? "+" : ""}{segHist.summary.totalGrowth}
                          </span>
                        </td>
                        <td className="text-right py-3 px-2">
                          {segHist.summary.averageCount}
                        </td>
                        <td className="text-right py-3 px-2">
                          {segHist.summary.maxCount}
                        </td>
                        <td className="text-right py-3 px-2">
                          {segHist.summary.minCount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
