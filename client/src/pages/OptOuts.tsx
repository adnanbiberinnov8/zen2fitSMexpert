import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Upload, Download, Plus, Trash2, Search, Loader2 } from "lucide-react";
import { format } from "date-fns";

interface OptOut {
  _id: string;
  email: string;
  country: string;
  source: string;
  optedOutAt: string;
}

interface OptOutsResponse {
  success: boolean;
  data: OptOut[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  filters: {
    sources: string[];
    countries: string[];
  };
}

export default function OptOuts() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [newOptOut, setNewOptOut] = useState({ email: "", country: "", source: "manual" });

  const { data, isLoading, refetch } = useQuery<OptOutsResponse>({
    queryKey: ["/api/optouts", page, search, countryFilter, sourceFilter],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: "50",
        ...(search && { search }),
        ...(countryFilter && { country: countryFilter }),
        ...(sourceFilter && { source: sourceFilter }),
      });
      const res = await fetch(`/api/optouts?${params}`);
      return res.json();
    },
  });

  const addMutation = useMutation({
    mutationFn: async (optOut: { email: string; country: string; source: string }) => {
      const res = await apiRequest("/api/optouts", "POST", optOut);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Success", description: "Opt-out added successfully" });
      setIsAddDialogOpen(false);
      setNewOptOut({ email: "", country: "", source: "manual" });
      queryClient.invalidateQueries({ queryKey: ["/api/optouts"] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest(`/api/optouts/${id}`, "DELETE");
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Success", description: "Opt-out removed" });
      queryClient.invalidateQueries({ queryKey: ["/api/optouts"] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const importMutation = useMutation({
    mutationFn: async (records: any[]) => {
      const res = await apiRequest("/api/optouts/import", "POST", { records });
      return res.json();
    },
    onSuccess: (result: any) => {
      toast({
        title: "Import Complete",
        description: `Imported ${result.imported} records, skipped ${result.skipped}`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/optouts"] });
    },
    onError: (error: any) => {
      toast({ title: "Import Failed", description: error.message, variant: "destructive" });
    },
  });

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const lines = text.split("\n").filter((line) => line.trim());
        
        const firstLine = lines[0];
        const delimiter = firstLine.includes(";") ? ";" : ",";
        
        const headers = firstLine.split(delimiter).map((h) => h.trim().toLowerCase().replace(/"/g, ""));

        const records = lines.slice(1).map((line) => {
          const escapedDelimiter = delimiter === ";" ? ";" : ",";
          const regex = new RegExp(`(".*?"|[^${escapedDelimiter}]+)`, "g");
          const values = line.match(regex)?.map((v) => v.replace(/^"|"$/g, "").trim()) || 
                         line.split(delimiter).map(v => v.trim());
          const record: any = {};
          headers.forEach((header, i) => {
            if (header === "email") record.email = values[i];
            else if (header === "country") record.country = values[i];
            else if (header === "source") record.source = values[i];
            else if (header === "optedoutat" || header === "when" || header === "date") record.optedOutAt = values[i];
          });
          return record;
        });

        importMutation.mutate(records.filter((r) => r.email));
      } catch (err) {
        toast({ title: "Parse Error", description: "Failed to parse CSV file", variant: "destructive" });
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleExport = () => {
    window.open("/api/optouts/export", "_blank");
  };

  const handleSearch = () => {
    setSearch(searchInput);
    setPage(1);
  };

  return (
    <div className="container mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Opt-Outs</h1>
          <p className="text-gray-500">Manage email opt-outs and unsubscribes</p>
        </div>
        <div className="flex gap-2">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".csv"
            className="hidden"
            data-testid="input-file-upload"
          />
          <Button
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={importMutation.isPending}
            data-testid="button-import"
          >
            {importMutation.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Upload className="h-4 w-4 mr-2" />
            )}
            Import CSV
          </Button>
          <Button variant="outline" onClick={handleExport} data-testid="button-export">
            <Download className="h-4 w-4 mr-2" />
            Export CSV
          </Button>
          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger asChild>
              <Button data-testid="button-add-optout">
                <Plus className="h-4 w-4 mr-2" />
                Add Opt-Out
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Opt-Out</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label>Email *</Label>
                  <Input
                    type="email"
                    value={newOptOut.email}
                    onChange={(e) => setNewOptOut({ ...newOptOut, email: e.target.value })}
                    placeholder="email@example.com"
                    data-testid="input-email"
                  />
                </div>
                <div>
                  <Label>Country</Label>
                  <Input
                    value={newOptOut.country}
                    onChange={(e) => setNewOptOut({ ...newOptOut, country: e.target.value })}
                    placeholder="RS, HR, SI, RO..."
                    data-testid="input-country"
                  />
                </div>
                <div>
                  <Label>Source *</Label>
                  <Input
                    value={newOptOut.source}
                    onChange={(e) => setNewOptOut({ ...newOptOut, source: e.target.value })}
                    placeholder="manual, sendgrid, user_request..."
                    data-testid="input-source"
                  />
                </div>
                <Button
                  className="w-full"
                  onClick={() => addMutation.mutate(newOptOut)}
                  disabled={!newOptOut.email || !newOptOut.source || addMutation.isPending}
                  data-testid="button-submit-optout"
                >
                  {addMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add Opt-Out"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card className="mb-4">
        <CardContent className="pt-4">
          <div className="flex gap-4 items-end">
            <div className="flex-1">
              <Label>Search Email</Label>
              <div className="flex gap-2">
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search by email..."
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  data-testid="input-search"
                />
                <Button onClick={handleSearch} data-testid="button-search">
                  <Search className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="w-40">
              <Label>Country</Label>
              <Select value={countryFilter} onValueChange={(v) => { setCountryFilter(v === "all" ? "" : v); setPage(1); }}>
                <SelectTrigger data-testid="select-country-filter">
                  <SelectValue placeholder="All countries" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All countries</SelectItem>
                  {data?.filters?.countries?.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-40">
              <Label>Source</Label>
              <Select value={sourceFilter} onValueChange={(v) => { setSourceFilter(v === "all" ? "" : v); setPage(1); }}>
                <SelectTrigger data-testid="select-source-filter">
                  <SelectValue placeholder="All sources" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sources</SelectItem>
                  {data?.filters?.sources?.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex justify-between items-center">
            <span>Opt-Out List</span>
            <span className="text-sm font-normal text-gray-500">
              {data?.pagination?.total || 0} total opt-outs
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Country</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Opted Out At</TableHead>
                    <TableHead className="w-16"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data?.data?.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-gray-500 py-8">
                        No opt-outs found
                      </TableCell>
                    </TableRow>
                  ) : (
                    data?.data?.map((optOut) => (
                      <TableRow key={optOut._id} data-testid={`row-optout-${optOut._id}`}>
                        <TableCell className="font-medium" data-testid={`text-email-${optOut._id}`}>
                          {optOut.email}
                        </TableCell>
                        <TableCell data-testid={`text-country-${optOut._id}`}>
                          {optOut.country || "-"}
                        </TableCell>
                        <TableCell data-testid={`text-source-${optOut._id}`}>
                          <span className="px-2 py-1 bg-gray-100 rounded text-sm">{optOut.source}</span>
                        </TableCell>
                        <TableCell data-testid={`text-date-${optOut._id}`}>
                          {optOut.optedOutAt ? format(new Date(optOut.optedOutAt), "MMM d, yyyy HH:mm") : "-"}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => deleteMutation.mutate(optOut._id)}
                            disabled={deleteMutation.isPending}
                            data-testid={`button-delete-${optOut._id}`}
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>

              {data?.pagination && data.pagination.totalPages > 1 && (
                <div className="flex justify-between items-center mt-4">
                  <span className="text-sm text-gray-500">
                    Page {data.pagination.page} of {data.pagination.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      data-testid="button-prev-page"
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => p + 1)}
                      disabled={page >= data.pagination.totalPages}
                      data-testid="button-next-page"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
