import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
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
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  TrendingUp,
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

  const toggleSegment = (segmentId: string) => {
    setSelectedSegmentIds((prev) =>
      prev.includes(segmentId)
        ? prev.filter((id) => id !== segmentId)
        : [...prev, segmentId]
    );
  };

  const removeSegment = (segmentId: string) => {
    setSelectedSegmentIds((prev) => prev.filter((id) => id !== segmentId));
  };

  const clearAllSegments = () => {
    setSelectedSegmentIds([]);
  };

  const selectedHistories = segmentHistories.filter((h) =>
    selectedSegmentIds.includes(h.segmentId)
  );

  const allDates = new Set<string>();
  selectedHistories.forEach((h) => {
    h.data.forEach((d) => allDates.add(d.date));
  });
  const sortedDates = Array.from(allDates).sort();

  const chartData = sortedDates.map((date) => {
    const point: Record<string, any> = { date };
    selectedHistories.forEach((h) => {
      const dataPoint = h.data.find((d) => d.date === date);
      point[h.segmentId] = dataPoint?.total ?? null;
    });
    return point;
  });

  const getSegmentColor = (segmentId: string) => {
    const index = selectedSegmentIds.indexOf(segmentId);
    return COLORS[index % COLORS.length];
  };

  const getSegmentName = (segmentId: string) => {
    const hist = segmentHistories.find((h) => h.segmentId === segmentId);
    return hist?.segmentName || segmentId;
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

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-purple-600" />
              Segment Trends
            </CardTitle>
            <div className="flex items-center gap-2">
              <Popover open={selectorOpen} onOpenChange={setSelectorOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" data-testid="button-add-segments">
                    <Plus className="h-4 w-4 mr-2" />
                    Add Segments
                    <ChevronDown className="h-4 w-4 ml-2" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[280px] p-0" align="end">
                  <div className="p-3 border-b">
                    <p className="text-sm font-medium">Select segments to track</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {selectedSegmentIds.length} selected
                    </p>
                  </div>
                  <ScrollArea className="h-[300px]">
                    <div className="p-2 space-y-1">
                      {segments.map((seg: any) => {
                        const isSelected = selectedSegmentIds.includes(seg._id);
                        const hasHistory = segmentHistories.some(
                          (h) => h.segmentId === seg._id
                        );
                        return (
                          <div
                            key={seg._id}
                            className={`flex items-center gap-3 p-2 rounded-md hover:bg-muted/50 cursor-pointer ${
                              !hasHistory ? "opacity-50" : ""
                            }`}
                            onClick={() => hasHistory && toggleSegment(seg._id)}
                            data-testid={`checkbox-segment-${seg._id}`}
                          >
                            <Checkbox
                              checked={isSelected}
                              disabled={!hasHistory}
                              onCheckedChange={() => hasHistory && toggleSegment(seg._id)}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{seg.name}</p>
                              {!hasHistory && (
                                <p className="text-xs text-muted-foreground">No history data</p>
                              )}
                            </div>
                            {isSelected && (
                              <div
                                className="w-3 h-3 rounded-full"
                                style={{ backgroundColor: getSegmentColor(seg._id) }}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </ScrollArea>
                </PopoverContent>
              </Popover>
              {selectedSegmentIds.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearAllSegments}
                  data-testid="button-clear-segments"
                >
                  Clear all
                </Button>
              )}
            </div>
          </div>

          {selectedSegmentIds.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-4">
              {selectedSegmentIds.map((segId) => (
                <Badge
                  key={segId}
                  variant="secondary"
                  className="flex items-center gap-1 pr-1"
                  style={{ borderLeft: `3px solid ${getSegmentColor(segId)}` }}
                >
                  <span className="truncate max-w-[150px]">{getSegmentName(segId)}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-4 w-4 p-0 hover:bg-transparent"
                    onClick={() => removeSegment(segId)}
                    data-testid={`button-remove-segment-${segId}`}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </Badge>
              ))}
            </div>
          )}
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div className="h-[400px] flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
            </div>
          ) : selectedSegmentIds.length === 0 ? (
            <div className="h-[400px] flex flex-col items-center justify-center text-muted-foreground">
              <BarChart3 className="h-16 w-16 mb-4 opacity-30" />
              <p className="text-lg font-medium">No segments selected</p>
              <p className="text-sm mt-1">Click "Add Segments" to select segments to track</p>
            </div>
          ) : chartData.length === 0 ? (
            <div className="h-[400px] flex flex-col items-center justify-center text-muted-foreground">
              <BarChart3 className="h-16 w-16 mb-4 opacity-30" />
              <p className="text-lg font-medium">No historical data available</p>
              <p className="text-sm mt-1">Click "Take Snapshot" to start recording segment history</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={400}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatDate}
                  tick={{ fontSize: 12 }}
                />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip
                  labelFormatter={(label) => `Date: ${label}`}
                  formatter={(value: number, name: string) => [
                    value?.toLocaleString() ?? "N/A",
                    getSegmentName(name),
                  ]}
                />
                <Legend
                  formatter={(value) => getSegmentName(value)}
                />
                {selectedSegmentIds.map((segId) => (
                  <Line
                    key={segId}
                    type="monotone"
                    dataKey={segId}
                    name={segId}
                    stroke={getSegmentColor(segId)}
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
