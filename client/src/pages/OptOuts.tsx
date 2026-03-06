import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
import { Upload, Download, Plus, Trash2, Search, Loader2, FileText, X, CheckCircle2, AlertCircle } from "lucide-react";
import { format } from "date-fns";

interface OptOut {
  id: string;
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

interface ImportFile {
  name: string;
  content: string;
  size: number;
}

interface ImportJob {
  id: string;
  status: string;
  progress: number;
  logs: Array<{ timestamp: string; level: string; message: string }>;
  result?: {
    totalFiles: number;
    processedFiles: number;
    totalEmails: number;
    importedEmails: number;
    skippedEmails: number;
    duplicateEmails: number;
  };
  error?: string;
}

export default function OptOuts({ embedded }: { embedded?: boolean } = {}) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const batchFileInputRef = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [newOptOut, setNewOptOut] = useState({ email: "", country: "", source: "manual" });
  
  // Batch CSV Import state
  const [isBatchImportDialogOpen, setIsBatchImportDialogOpen] = useState(false);
  const [importFiles, setImportFiles] = useState<ImportFile[]>([]);
  const [importSource, setImportSource] = useState("csv_import");
  const [importJobId, setImportJobId] = useState<string | null>(null);
  const [importJob, setImportJob] = useState<ImportJob | null>(null);
  const [isStartingImport, setIsStartingImport] = useState(false);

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

  // Poll import job status
  useEffect(() => {
    if (!importJobId) return;

    const pollJob = async () => {
      try {
        const res = await fetch(`/api/optouts/import-job/${importJobId}`);
        const data = await res.json();
        if (data.success) {
          setImportJob(data.job);
          if (data.job.status === 'completed' || data.job.status === 'failed') {
            queryClient.invalidateQueries({ queryKey: ["/api/optouts"] });
          }
        }
      } catch (err) {
        console.error('Error polling import job:', err);
      }
    };

    pollJob();
    const interval = setInterval(pollJob, 2000);

    return () => clearInterval(interval);
  }, [importJobId]);

  // Handle batch file selection
  const handleBatchFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const newFiles: ImportFile[] = [];
    
    for (const file of Array.from(files)) {
      const content = await readFileAsBase64(file);
      newFiles.push({
        name: file.name,
        content,
        size: file.size,
      });
    }

    setImportFiles(prev => [...prev, ...newFiles]);
    if (batchFileInputRef.current) batchFileInputRef.current.value = "";
  };

  const readFileAsBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        // Remove data:text/csv;base64, prefix
        const base64 = result.split(',')[1] || btoa(result);
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const removeImportFile = (index: number) => {
    setImportFiles(prev => prev.filter((_, i) => i !== index));
  };

  const startBatchImport = async () => {
    if (importFiles.length === 0) return;

    setIsStartingImport(true);
    try {
      const res = await apiRequest("/api/optouts/import-csv-job", "POST", {
        files: importFiles.map(f => ({ name: f.name, content: f.content })),
        source: importSource,
      });
      const data = await res.json();
      if (data.success) {
        setImportJobId(data.jobId);
        toast({ title: "Import Started", description: `Processing ${importFiles.length} file(s)...` });
      } else {
        toast({ title: "Error", description: data.error, variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsStartingImport(false);
    }
  };

  const resetBatchImport = () => {
    setImportFiles([]);
    setImportJobId(null);
    setImportJob(null);
    setImportSource("csv_import");
  };

  const closeBatchImportDialog = () => {
    setIsBatchImportDialogOpen(false);
    resetBatchImport();
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  return (
    <div className={embedded ? "py-4" : "container mx-auto px-4 sm:px-6 py-4 sm:py-6"}>
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
        {!embedded && (
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Opt-Outs</h1>
            <p className="text-sm sm:text-base text-gray-500">Manage email opt-outs and unsubscribes</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".csv"
            className="hidden"
            data-testid="input-file-upload"
          />
          <input
            type="file"
            ref={batchFileInputRef}
            onChange={handleBatchFileSelect}
            accept=".csv"
            multiple
            className="hidden"
            data-testid="input-batch-file-upload"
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
          <Dialog open={isBatchImportDialogOpen} onOpenChange={(open) => open ? setIsBatchImportDialogOpen(true) : closeBatchImportDialog()}>
            <DialogTrigger asChild>
              <Button variant="outline" data-testid="button-batch-import">
                <FileText className="h-4 w-4 mr-2" />
                Batch Import
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Batch CSV Import</DialogTitle>
              </DialogHeader>
              
              {!importJobId ? (
                <div className="space-y-4">
                  <div>
                    <Label>Source Label</Label>
                    <Input
                      value={importSource}
                      onChange={(e) => setImportSource(e.target.value)}
                      placeholder="csv_import, sendgrid_export, etc."
                      data-testid="input-import-source"
                    />
                    <p className="text-xs text-gray-500 mt-1">This label will be applied to all imported opt-outs</p>
                  </div>

                  <div>
                    <Label>CSV Files</Label>
                    <div className="border-2 border-dashed rounded-lg p-4 mt-2">
                      <div className="text-center">
                        <Button
                          variant="outline"
                          onClick={() => batchFileInputRef.current?.click()}
                          data-testid="button-select-files"
                        >
                          <Upload className="h-4 w-4 mr-2" />
                          Select CSV Files
                        </Button>
                        <p className="text-xs text-gray-500 mt-2">Select one or more CSV files with an "Email" column</p>
                      </div>
                    </div>
                  </div>

                  {importFiles.length > 0 && (
                    <div className="space-y-2">
                      <Label>Selected Files ({importFiles.length})</Label>
                      <div className="max-h-40 overflow-y-auto border rounded-lg divide-y">
                        {importFiles.map((file, index) => (
                          <div key={index} className="flex items-center justify-between p-2 hover:bg-gray-50">
                            <div className="flex items-center gap-2">
                              <FileText className="h-4 w-4 text-gray-400" />
                              <span className="text-sm">{file.name}</span>
                              <span className="text-xs text-gray-400">({formatBytes(file.size)})</span>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => removeImportFile(index)}
                              data-testid={`button-remove-file-${index}`}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <Button
                    className="w-full"
                    onClick={startBatchImport}
                    disabled={importFiles.length === 0 || isStartingImport}
                    data-testid="button-start-import"
                  >
                    {isStartingImport ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4 mr-2" />
                    )}
                    Start Import ({importFiles.length} file{importFiles.length !== 1 ? 's' : ''})
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    {importJob?.status === 'completed' ? (
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                    ) : importJob?.status === 'failed' ? (
                      <AlertCircle className="h-5 w-5 text-red-500" />
                    ) : (
                      <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
                    )}
                    <span className="font-medium capitalize">{importJob?.status || 'Starting...'}</span>
                  </div>

                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span>Progress</span>
                      <span>{importJob?.progress || 0}%</span>
                    </div>
                    <Progress value={importJob?.progress || 0} />
                  </div>

                  {importJob?.result && (
                    <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                      <h4 className="font-medium">Import Results</h4>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div>Files Processed:</div>
                        <div className="font-medium">{importJob.result.processedFiles} / {importJob.result.totalFiles}</div>
                        <div>Total Rows:</div>
                        <div className="font-medium">{importJob.result.totalEmails}</div>
                        <div>New Opt-Outs:</div>
                        <div className="font-medium text-green-600">{importJob.result.importedEmails}</div>
                        <div>Duplicates:</div>
                        <div className="font-medium text-yellow-600">{importJob.result.duplicateEmails}</div>
                        <div>Skipped:</div>
                        <div className="font-medium text-gray-500">{importJob.result.skippedEmails}</div>
                      </div>
                    </div>
                  )}

                  {importJob?.logs && importJob.logs.length > 0 && (
                    <div>
                      <Label>Logs</Label>
                      <div className="max-h-40 overflow-y-auto border rounded-lg p-2 mt-1 bg-gray-900 text-gray-100 font-mono text-xs">
                        {importJob.logs.map((log, i) => (
                          <div key={i} className={`
                            ${log.level === 'error' ? 'text-red-400' : ''}
                            ${log.level === 'warning' ? 'text-yellow-400' : ''}
                            ${log.level === 'success' ? 'text-green-400' : ''}
                          `}>
                            [{format(new Date(log.timestamp), 'HH:mm:ss')}] {log.message}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(importJob?.status === 'completed' || importJob?.status === 'failed') && (
                    <div className="flex gap-2">
                      <Button variant="outline" className="flex-1" onClick={resetBatchImport} data-testid="button-import-another">
                        Import More Files
                      </Button>
                      <Button className="flex-1" onClick={closeBatchImportDialog} data-testid="button-close-import">
                        Close
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </DialogContent>
          </Dialog>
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
          <div className="flex flex-col sm:flex-row gap-4 sm:items-end">
            <div className="flex-1 min-w-0">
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
            <div className="flex gap-4 flex-wrap">
              <div className="w-full sm:w-40">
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
              <div className="w-full sm:w-40">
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
              <div className="overflow-x-auto -mx-4 sm:mx-0">
              <Table className="min-w-[600px]">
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
                      <TableRow key={optOut.id} data-testid={`row-optout-${optOut.id}`}>
                        <TableCell className="font-medium" data-testid={`text-email-${optOut.id}`}>
                          {optOut.email}
                        </TableCell>
                        <TableCell data-testid={`text-country-${optOut.id}`}>
                          {optOut.country || "-"}
                        </TableCell>
                        <TableCell data-testid={`text-source-${optOut.id}`}>
                          <span className="px-2 py-1 bg-gray-100 rounded text-sm">{optOut.source}</span>
                        </TableCell>
                        <TableCell data-testid={`text-date-${optOut.id}`}>
                          {optOut.optedOutAt ? format(new Date(optOut.optedOutAt), "MMM d, yyyy HH:mm") : "-"}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => deleteMutation.mutate(optOut.id)}
                            disabled={deleteMutation.isPending}
                            data-testid={`button-delete-${optOut.id}`}
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
              </div>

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
