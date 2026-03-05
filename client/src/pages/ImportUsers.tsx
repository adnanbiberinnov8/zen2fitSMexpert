import { useState, useCallback } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Upload, FileSpreadsheet, ArrowRight, CheckCircle2, XCircle, Loader2, Download } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface ParseResult {
  headers: string[];
  sampleRows: any[][];
  totalRows: number;
}

interface JobResult {
  id: string;
  jobType: string;
  status: string;
  progress: number;
  totalItems: number;
  processedItems: number;
  result: any;
  error: string | null;
  logs: any[];
}

const USER_FIELDS = [
  { field: "", label: "-- Skip --", required: false },
  { field: "email", label: "Email (required)", required: true },
  { field: "firstName", label: "First Name", required: false },
  { field: "lastName", label: "Last Name", required: false },
  { field: "phone", label: "Phone", required: false },
  { field: "country", label: "Country", required: false },
  { field: "city", label: "City", required: false },
  { field: "language", label: "Language", required: false },
  { field: "dateOfBirth", label: "Date of Birth", required: false },
  { field: "userType", label: "User Type", required: false },
  { field: "source", label: "Source", required: false },
  { field: "consentEmail", label: "Email Consent", required: false },
  { field: "consentSms", label: "SMS Consent", required: false },
  { field: "consent", label: "General Consent", required: false },
  { field: "tags", label: "Tags", required: false },
];

export default function ImportUsers() {
  const { toast } = useToast();
  const [step, setStep] = useState<"upload" | "mapping" | "importing" | "done">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [userType, setUserType] = useState<"cold" | "loyalty" | "newsletter">("cold");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);

  const parseMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/excel-import/parse", { method: "POST", body: formData });
      if (!res.ok) throw new Error((await res.json()).error || "Failed to parse file");
      return res.json() as Promise<ParseResult>;
    },
    onSuccess: (data) => {
      setParseResult(data);
      // Auto-map columns by matching header names to field names/labels
      const autoMapping: Record<string, string> = {};
      const usedFields = new Set<string>();
      for (const header of data.headers) {
        const norm = header.toLowerCase().replace(/[\s_\-()]/g, "");
        const match = USER_FIELDS.find(f => {
          if (!f.field || usedFields.has(f.field)) return false;
          const fieldNorm = f.field.toLowerCase();
          const labelNorm = f.label.toLowerCase().replace(/[\s_\-()]/g, "");
          return norm === fieldNorm || norm === labelNorm || labelNorm.startsWith(norm) || norm.startsWith(fieldNorm);
        });
        if (match) {
          autoMapping[header] = match.field;
          usedFields.add(match.field);
        }
      }
      setColumnMapping(autoMapping);
      setStep("mapping");
    },
    onError: (error: Error) => {
      toast({ title: "Parse Error", description: error.message, variant: "destructive" });
    },
  });

  const startImportMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("No file selected");
      const formData = new FormData();
      formData.append("file", file);
      formData.append("config", JSON.stringify({
        columnMapping,
        userType,
        source: "excel_import",
        defaultConsent: false,
        skipDuplicates,
        updateExisting,
      }));
      const res = await fetch("/api/excel-import/start", { method: "POST", body: formData });
      if (!res.ok) throw new Error((await res.json()).error || "Failed to start import");
      return res.json() as Promise<{ jobId: string }>;
    },
    onSuccess: (data) => {
      setJobId(data.jobId);
      setStep("importing");
    },
    onError: (error: Error) => {
      toast({ title: "Import Error", description: error.message, variant: "destructive" });
    },
  });

  const jobQuery = useQuery<JobResult>({
    queryKey: ["/api/excel-import/jobs", jobId],
    queryFn: async () => {
      const res = await fetch(`/api/excel-import/jobs/${jobId}`);
      if (!res.ok) throw new Error("Failed to get job status");
      return res.json();
    },
    enabled: !!jobId && step === "importing",
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data && (data.status === "completed" || data.status === "failed" || data.status === "cancelled")) return false;
      return 2000;
    },
  });

  const jobData = jobQuery.data;
  const isJobDone = jobData && ["completed", "failed", "cancelled"].includes(jobData.status);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setFile(selected);
      parseMutation.mutate(selected);
    }
  }, []);

  const hasEmailMapping = Object.values(columnMapping).includes("email");

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1E3A5F]">Import Users</h1>
        <p className="text-sm text-[#6B7280] mt-1">Upload an Excel file to import users into the CDP</p>
      </div>

      {/* Step indicators */}
      <div className="flex items-center gap-2 text-sm">
        <Badge variant={step === "upload" ? "default" : "secondary"}>1. Upload</Badge>
        <ArrowRight className="w-4 h-4 text-gray-400" />
        <Badge variant={step === "mapping" ? "default" : "secondary"}>2. Map Columns</Badge>
        <ArrowRight className="w-4 h-4 text-gray-400" />
        <Badge variant={step === "importing" || step === "done" ? "default" : "secondary"}>3. Import</Badge>
      </div>

      {/* Step 1: Upload */}
      {step === "upload" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5" />
              Upload Excel File
            </CardTitle>
            <CardDescription>Select an .xlsx or .xls file with user data</CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex flex-col items-center justify-center w-full h-48 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-[#1E3A5F] hover:bg-gray-50 transition-colors">
              <Upload className="w-10 h-10 text-gray-400 mb-2" />
              <span className="text-sm text-gray-600">Click to select Excel file</span>
              <span className="text-xs text-gray-400 mt-1">Max 20MB - .xlsx or .xls</span>
              <input type="file" className="hidden" accept=".xlsx,.xls" onChange={handleFileSelect} />
            </label>
            {parseMutation.isPending && (
              <div className="flex items-center gap-2 mt-4 text-sm text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Parsing file...
              </div>
            )}
            <div className="mt-4 pt-4 border-t">
              <a href="/sample-import.xlsx" download className="inline-flex items-center gap-2 text-sm text-[#1E3A5F] hover:underline">
                <Download className="w-4 h-4" />
                Download sample Excel template
              </a>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Column Mapping */}
      {step === "mapping" && parseResult && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Map Columns</CardTitle>
              <CardDescription>
                {parseResult.totalRows} rows found. Map Excel columns to user fields.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {parseResult.headers.map((header) => (
                  <div key={header} className="flex items-center gap-3">
                    <span className="text-sm font-medium min-w-[140px] truncate" title={header}>
                      {header}
                    </span>
                    <ArrowRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <Select
                      value={columnMapping[header] || ""}
                      onValueChange={(value) =>
                        setColumnMapping((prev) => ({ ...prev, [header]: value }))
                      }
                    >
                      <SelectTrigger className="w-[180px]">
                        <SelectValue placeholder="Skip" />
                      </SelectTrigger>
                      <SelectContent>
                        {USER_FIELDS.map((f) => (
                          <SelectItem key={f.field || "skip"} value={f.field || "skip"}>
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Sample Data Preview */}
          <Card>
            <CardHeader>
              <CardTitle>Sample Data (first 5 rows)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      {parseResult.headers.map((h) => (
                        <th key={h} className="text-left p-2 font-medium text-gray-600">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parseResult.sampleRows.map((row, i) => (
                      <tr key={i} className="border-b last:border-0">
                        {row.map((cell, j) => (
                          <td key={j} className="p-2 text-gray-700 max-w-[200px] truncate">{String(cell ?? "")}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Import Options */}
          <Card>
            <CardHeader>
              <CardTitle>Import Options</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <Label>Default User Type:</Label>
                <Select value={userType} onValueChange={(v: any) => setUserType(v)}>
                  <SelectTrigger className="w-[150px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cold">Cold</SelectItem>
                    <SelectItem value="loyalty">Loyalty</SelectItem>
                    <SelectItem value="newsletter">Newsletter</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between">
                <Label>Skip duplicate emails</Label>
                <Switch checked={skipDuplicates} onCheckedChange={setSkipDuplicates} />
              </div>
              <div className="flex items-center justify-between">
                <Label>Update existing users on duplicate</Label>
                <Switch checked={updateExisting} onCheckedChange={setUpdateExisting} />
              </div>

              <div className="flex justify-between items-center pt-4 border-t">
                <Button variant="outline" onClick={() => { setStep("upload"); setFile(null); setParseResult(null); }}>
                  Back
                </Button>
                <Button
                  onClick={() => startImportMutation.mutate()}
                  disabled={!hasEmailMapping || startImportMutation.isPending}
                >
                  {startImportMutation.isPending ? (
                    <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Starting...</>
                  ) : (
                    `Import ${parseResult.totalRows} Users`
                  )}
                </Button>
              </div>
              {!hasEmailMapping && (
                <p className="text-sm text-red-500">You must map at least the Email column.</p>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Step 3: Importing */}
      {(step === "importing") && jobData && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {jobData.status === "completed" ? (
                <><CheckCircle2 className="w-5 h-5 text-green-500" /> Import Complete</>
              ) : jobData.status === "failed" ? (
                <><XCircle className="w-5 h-5 text-red-500" /> Import Failed</>
              ) : (
                <><Loader2 className="w-5 h-5 animate-spin" /> Importing...</>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress value={jobData.progress} className="h-3" />
            <div className="flex justify-between text-sm text-gray-600">
              <span>{jobData.processedItems} / {jobData.totalItems} processed</span>
              <span>{jobData.progress}%</span>
            </div>

            {jobData.result && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4">
                <div className="text-center p-3 bg-green-50 rounded-lg">
                  <div className="text-2xl font-bold text-green-600">{jobData.result.imported || 0}</div>
                  <div className="text-xs text-green-700">Imported</div>
                </div>
                <div className="text-center p-3 bg-yellow-50 rounded-lg">
                  <div className="text-2xl font-bold text-yellow-600">{jobData.result.duplicates || 0}</div>
                  <div className="text-xs text-yellow-700">Duplicates</div>
                </div>
                <div className="text-center p-3 bg-gray-50 rounded-lg">
                  <div className="text-2xl font-bold text-gray-600">{jobData.result.skipped || 0}</div>
                  <div className="text-xs text-gray-700">Skipped</div>
                </div>
                <div className="text-center p-3 bg-red-50 rounded-lg">
                  <div className="text-2xl font-bold text-red-600">{jobData.result.errors || 0}</div>
                  <div className="text-xs text-red-700">Errors</div>
                </div>
              </div>
            )}

            {jobData.error && (
              <div className="p-3 bg-red-50 rounded-lg text-sm text-red-700">{jobData.error}</div>
            )}

            {isJobDone && (
              <div className="flex gap-2 pt-4">
                <Button onClick={() => { setStep("upload"); setFile(null); setParseResult(null); setJobId(null); }}>
                  Import Another File
                </Button>
                <Button variant="outline" onClick={() => window.location.href = "/users"}>
                  View Users
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
