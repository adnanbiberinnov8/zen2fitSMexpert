import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Calendar,
  Loader2,
  BarChart3,
  Camera,
  ChevronDown,
  X,
  Plus,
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
  "#14b8a6",
  "#f97316",
  "#a855f7",
  "#3b82f6",
];

export default function CustomersDashboard() {
  const { toast } = useToast();
  const [range, setRange] = useState<Range>("30d");
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [selectedSegmentIds, setSelectedSegmentIds] = useState<string[]>([]);
  const [selectorOpen, setSelectorOpen] = useState(false);

  const { data: historyData, isLoading: historyLoading } = useQuery<{ success: boolean; data: HistoryOverview }>({
    queryKey: [`/api/segments/history/overview?range=${range}&granularity=${granularity}`],
  });

  const { data: segmentsData } = useQuery<{ success: boolean; data: any[] }>({
    queryKey: ["/api/segments"],
  });

  const { data: settingsData } = useQuery<{ success: boolean; data: { selectedSegments: string[] } }>({
    queryKey: ["/api/dashboard/settings/analytics"],
  });

  useEffect(() => {
    if (settingsData?.data?.selectedSegments) {
      setSelectedSegmentIds(settingsData.data.selectedSegments);
    }
  }, [settingsData]);

  const saveSegmentsMutation = useMutation({
    mutationFn: async (segmentIds: string[]) => {
      return apiRequest("/api/dashboard/settings/analytics/segments", "POST", { segmentIds });
    },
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
      queryClient.invalidateQueries({ queryKey: [`/api/segments/history/overview?range=${range}&granularity=${granularity}`] });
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
  const segmentHistories = overview?.segments || [];

  const addSegment = (segmentId: string) => {
    if (!selectedSegmentIds.includes(segmentId)) {
      const newIds = [...selectedSegmentIds, segmentId];
      setSelectedSegmentIds(newIds);
      saveSegmentsMutation.mutate(newIds);
    }
    setSelectorOpen(false);
  };

  const removeSegment = (segmentId: string) => {
    const newIds = selectedSegmentIds.filter((id) => id !== segmentId);
    setSelectedSegmentIds(newIds);
    saveSegmentsMutation.mutate(newIds);
  };

  const getSegmentHistory = (segmentId: string): SegmentHistory | undefined => {
    return segmentHistories.find((h) => h.segmentId === segmentId);
  };

  const getSegmentColor = (index: number) => {
    return COLORS[index % COLORS.length];
  };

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

  const availableSegments = segments.filter((seg: any) => {
    const hasHistory = segmentHistories.some((h) => h.segmentId === seg._id);
    const notSelected = !selectedSegmentIds.includes(seg._id);
    return hasHistory && notSelected;
  });

  return (
    <div className="px-4 sm:px-6 py-4 sm:py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="h-7 w-7 text-purple-600" />
            Analytics
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track segment trends over time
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
            onClick={() => queryClient.invalidateQueries({ queryKey: [`/api/segments/history/overview?range=${range}&granularity=${granularity}`] })}
            data-testid="button-refresh"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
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

        <Popover open={selectorOpen} onOpenChange={setSelectorOpen}>
          <PopoverTrigger asChild>
            <Button variant="default" size="sm" data-testid="button-add-segment">
              <Plus className="h-4 w-4 mr-2" />
              Add Segment
              <ChevronDown className="h-4 w-4 ml-2" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[300px] p-0" align="start">
            <div className="p-3 border-b">
              <p className="text-sm font-medium">Select a segment to track</p>
            </div>
            <ScrollArea className="h-[300px]">
              <div className="p-2 space-y-1">
                {historyLoading ? (
                  <div className="p-4 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : availableSegments.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    {segmentHistories.length === 0 
                      ? "No segment history available. Click 'Take Snapshot' to record data."
                      : "All segments with history are already added."}
                  </div>
                ) : (
                  availableSegments.map((seg: any) => (
                    <div
                      key={seg._id}
                      className="flex items-center gap-3 p-2 rounded-md hover:bg-muted cursor-pointer transition-colors"
                      onClick={() => addSegment(seg._id)}
                      data-testid={`option-segment-${seg._id}`}
                    >
                      <Plus className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium truncate">{seg.name}</span>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </PopoverContent>
        </Popover>
      </div>

      {selectedSegmentIds.length === 0 ? (
        <Card>
          <CardContent className="py-16">
            <div className="flex flex-col items-center justify-center text-muted-foreground">
              <BarChart3 className="h-16 w-16 mb-4 opacity-30" />
              <p className="text-lg font-medium">No segments added</p>
              <p className="text-sm mt-1">Click "Add Segment" to start tracking segment trends</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {selectedSegmentIds.map((segId, index) => {
            const history = getSegmentHistory(segId);
            const color = getSegmentColor(index);
            
            if (!history) {
              return (
                <Card key={segId}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base font-medium">Loading...</CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0"
                        onClick={() => removeSegment(segId)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-[200px] w-full" />
                  </CardContent>
                </Card>
              );
            }

            const latestData = history.data.length > 0 ? history.data[history.data.length - 1] : null;
            const growth = history.summary.totalGrowth;
            
            return (
              <Card key={segId}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div 
                        className="w-3 h-3 rounded-full" 
                        style={{ backgroundColor: color }}
                      />
                      <CardTitle className="text-base font-medium truncate max-w-[250px]">
                        {history.segmentName}
                      </CardTitle>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0"
                      onClick={() => removeSegment(segId)}
                      data-testid={`button-remove-segment-${segId}`}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex items-center gap-4 mt-2">
                    <div className="flex items-center gap-1">
                      <span className="text-2xl font-bold">{latestData?.total?.toLocaleString() || 0}</span>
                      <span className="text-sm text-muted-foreground">users</span>
                    </div>
                    <Badge 
                      variant={growth >= 0 ? "default" : "destructive"}
                      className={growth >= 0 ? "bg-green-100 text-green-700 hover:bg-green-100" : ""}
                    >
                      {growth >= 0 ? (
                        <TrendingUp className="h-3 w-3 mr-1" />
                      ) : (
                        <TrendingDown className="h-3 w-3 mr-1" />
                      )}
                      {growth >= 0 ? "+" : ""}{growth}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  {history.data.length === 0 ? (
                    <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm">
                      No data points available
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={200}>
                      <LineChart data={history.data}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis
                          dataKey="date"
                          tickFormatter={formatDate}
                          tick={{ fontSize: 11 }}
                        />
                        <YAxis tick={{ fontSize: 11 }} width={50} />
                        <Tooltip
                          labelFormatter={(label) => `Date: ${label}`}
                          formatter={(value: number) => [value?.toLocaleString(), "Users"]}
                        />
                        <Line
                          type="monotone"
                          dataKey="total"
                          stroke={color}
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
