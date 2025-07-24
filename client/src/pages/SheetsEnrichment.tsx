import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ExternalLink, Download, AlertCircle, CheckCircle2, Settings, Database } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { enrichContactsFromSheets } from "@/lib/api";

interface EnrichmentConfig {
  sheetUrl: string;
  emailColumn: string;
  phoneColumn: string;
  firstNameColumn: string;
  lastNameColumn: string;
  countryColumn: string;
  interestColumn: string;
  smsConsentColumn: string;
  gdprConsentColumn: string;
  unsubscribedColumn: string;
  overrideExisting: boolean;
  lastRun?: string;
  totalEnriched?: number;
}

export default function SheetsEnrichment() {
  const [config, setConfig] = useState<EnrichmentConfig>({
    sheetUrl: "https://docs.google.com/spreadsheets/d/1AkepERIzbe9S_gjx4HHVo6QwpiCeqb9QTwxBzrlLYSo/edit?gid=2094426874#gid=2094426874",
    emailColumn: "Email",
    phoneColumn: "Phone", 
    firstNameColumn: "First Name",
    lastNameColumn: "Last Name",
    countryColumn: "Country",
    interestColumn: "Interest",
    smsConsentColumn: "SMS Consent",
    gdprConsentColumn: "GDPR Consent", 
    unsubscribedColumn: "Is_Unsubscribed",
    overrideExisting: false
  });

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Get enrichment stats
  const { data: statsData } = useQuery({
    queryKey: ["/api/dashboard/stats"],
    staleTime: 30 * 1000,
  });

  // Google Sheets enrichment mutation
  const enrichmentMutation = useMutation({
    mutationFn: () => enrichContactsFromSheets(config.sheetUrl, config.overrideExisting),
    onSuccess: (response) => {
      if (response.success) {
        toast({
          title: `${config.overrideExisting ? 'Data Override' : 'Enrichment'} Complete`,
          description: `${config.overrideExisting ? 'Updated' : 'Enhanced'} ${response.data.enrichedCount} contacts with ${response.data.phoneEnrichedCount} phones, ${response.data.countryEnrichedCount} countries, ${response.data.interestEnrichedCount} interests, and ${response.data.consentEnrichedCount} consent updates`,
        });
        
        // Update config with last run info
        setConfig(prev => ({
          ...prev,
          lastRun: new Date().toISOString(),
          totalEnriched: (prev.totalEnriched || 0) + response.data.enrichedCount
        }));
        
        // Refresh related data
        queryClient.invalidateQueries({ queryKey: ["/api/users"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      } else {
        toast({
          title: "Enrichment Failed",
          description: response.message || "Failed to enrich contacts",
          variant: "destructive",
        });
      }
    },
    onError: () => {
      toast({
        title: "Enrichment Failed", 
        description: "An error occurred while enriching contacts",
        variant: "destructive",
      });
    },
  });

  const handleRunEnrichment = () => {
    if (!config.sheetUrl) {
      toast({
        title: "Configuration Required",
        description: "Please provide a Google Sheets URL",
        variant: "destructive",
      });
      return;
    }
    enrichmentMutation.mutate();
  };

  const convertToCSVUrl = (sheetUrl: string) => {
    try {
      const url = new URL(sheetUrl);
      const pathParts = url.pathname.split('/');
      const spreadsheetId = pathParts[3];
      const gidMatch = url.hash.match(/gid=(\d+)/);
      const gid = gidMatch ? gidMatch[1] : '0';
      
      return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
    } catch {
      return null;
    }
  };

  const csvUrl = convertToCSVUrl(config.sheetUrl);

  return (
    <div className="dashboard-bg min-h-screen">
      <div className="p-6">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2 text-[#000000]">Google Sheets Enrichment</h1>
          <p className="text-[#707070cc]">Connect and enrich user data from Google Sheets sources</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Configuration Panel */}
          <div className="lg:col-span-2 space-y-6">
            {/* Sheet Configuration */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-5 w-5" />
                  Sheet Configuration
                </CardTitle>
                <CardDescription>
                  Configure your Google Sheets data source and column mappings
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="sheetUrl">Google Sheets URL</Label>
                  <Input
                    id="sheetUrl"
                    value={config.sheetUrl}
                    onChange={(e) => setConfig(prev => ({ ...prev, sheetUrl: e.target.value }))}
                    placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=..."
                    className="font-mono text-sm"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Make sure the sheet is publicly accessible or shared with view permissions
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <Label htmlFor="emailColumn">Email Column *</Label>
                    <Input
                      id="emailColumn"
                      value={config.emailColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, emailColumn: e.target.value }))}
                      placeholder="Email"
                      className="border-blue-200"
                    />
                  </div>
                  <div>
                    <Label htmlFor="phoneColumn">Phone Column</Label>
                    <Input
                      id="phoneColumn"
                      value={config.phoneColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, phoneColumn: e.target.value }))}
                      placeholder="Phone"
                    />
                  </div>
                  <div>
                    <Label htmlFor="firstNameColumn">First Name Column</Label>
                    <Input
                      id="firstNameColumn"
                      value={config.firstNameColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, firstNameColumn: e.target.value }))}
                      placeholder="First Name"
                    />
                  </div>
                  <div>
                    <Label htmlFor="lastNameColumn">Last Name Column</Label>
                    <Input
                      id="lastNameColumn"
                      value={config.lastNameColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, lastNameColumn: e.target.value }))}
                      placeholder="Last Name"
                    />
                  </div>
                  <div>
                    <Label htmlFor="countryColumn">Country Column</Label>
                    <Input
                      id="countryColumn"
                      value={config.countryColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, countryColumn: e.target.value }))}
                      placeholder="Country"
                    />
                  </div>
                  <div>
                    <Label htmlFor="interestColumn">Interest Column</Label>
                    <Input
                      id="interestColumn"
                      value={config.interestColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, interestColumn: e.target.value }))}
                      placeholder="Interest"
                    />
                  </div>
                  <div>
                    <Label htmlFor="smsConsentColumn">SMS Consent Column</Label>
                    <Input
                      id="smsConsentColumn"
                      value={config.smsConsentColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, smsConsentColumn: e.target.value }))}
                      placeholder="SMS Consent"
                    />
                  </div>
                  <div>
                    <Label htmlFor="gdprConsentColumn">GDPR Consent Column</Label>
                    <Input
                      id="gdprConsentColumn"
                      value={config.gdprConsentColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, gdprConsentColumn: e.target.value }))}
                      placeholder="GDPR Consent"
                    />
                  </div>
                  <div>
                    <Label htmlFor="unsubscribedColumn">Unsubscribed Column</Label>
                    <Input
                      id="unsubscribedColumn"
                      value={config.unsubscribedColumn}
                      onChange={(e) => setConfig(prev => ({ ...prev, unsubscribedColumn: e.target.value }))}
                      placeholder="Is_Unsubscribed"
                    />
                  </div>
                </div>

                {/* Override Mode Toggle */}
                <div className="border rounded-lg p-4 bg-gray-50">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <Label className="text-base font-medium">Override Existing Data</Label>
                      <p className="text-sm text-gray-600">
                        {config.overrideExisting 
                          ? "Will replace existing user data with sheet data" 
                          : "Will only fill empty fields, preserving existing data"
                        }
                      </p>
                    </div>
                    <Switch
                      checked={config.overrideExisting}
                      onCheckedChange={(checked) => setConfig(prev => ({ ...prev, overrideExisting: checked }))}
                    />
                  </div>
                  {config.overrideExisting && (
                    <Alert className="mt-3">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>
                        <strong>Warning:</strong> Override mode will replace existing user data with values from your sheet. This action cannot be undone.
                      </AlertDescription>
                    </Alert>
                  )}
                </div>

                {csvUrl && (
                  <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      <div className="flex items-center justify-between">
                        <span>CSV URL generated successfully</span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(csvUrl, '_blank')}
                        >
                          <ExternalLink className="h-4 w-4 mr-1" />
                          Preview CSV
                        </Button>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>

            {/* Run Enrichment */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-5 w-5" />
                  Run Enrichment
                </CardTitle>
                <CardDescription>
                  Process data from your configured Google Sheet to enrich user profiles
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      The enrichment process will:
                      <ul className="list-disc list-inside mt-2 space-y-1">
                        <li>Match users by email address</li>
                        <li>{config.overrideExisting ? "Replace existing" : "Update missing"} phone numbers and country information</li>
                        <li>{config.overrideExisting ? "Replace existing" : "Fill in"} first and last names {config.overrideExisting ? "" : "where missing"}</li>
                        <li>Add user interests and update consent preferences</li>
                        <li>Process SMS consent, GDPR consent, and unsubscribe status</li>
                        <li>{config.overrideExisting ? "Override all existing data with sheet values" : "Only update empty fields (won't overwrite existing data)"}</li>
                      </ul>
                    </AlertDescription>
                  </Alert>

                  <Button
                    onClick={handleRunEnrichment}
                    disabled={enrichmentMutation.isPending || !config.sheetUrl}
                    className="w-full"
                    size="lg"
                  >
                    <RefreshCw className={`h-4 w-4 mr-2 ${enrichmentMutation.isPending ? 'animate-spin' : ''}`} />
                    {enrichmentMutation.isPending ? "Enriching Data..." : "Start Enrichment"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Status & Stats Sidebar */}
          <div className="space-y-6">
            {/* Current Status */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Enrichment Status</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-2">
                  {enrichmentMutation.isPending ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin text-blue-500" />
                      <Badge variant="secondary">Running</Badge>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-green-500" />
                      <Badge variant="outline">Ready</Badge>
                    </>
                  )}
                </div>

                {config.lastRun && (
                  <div>
                    <Label className="text-sm font-medium">Last Run</Label>
                    <p className="text-sm text-gray-600">
                      {new Date(config.lastRun).toLocaleDateString()} at{' '}
                      {new Date(config.lastRun).toLocaleTimeString()}
                    </p>
                  </div>
                )}

                {config.totalEnriched && (
                  <div>
                    <Label className="text-sm font-medium">Total Enriched</Label>
                    <p className="text-2xl font-bold text-green-600">{config.totalEnriched}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Data Coverage Stats */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Data Coverage</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {statsData && (statsData as any)?.data && (
                  <>
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span>Phone Numbers</span>
                        <span>{(statsData as any).data.phonePercentage}%</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div 
                          className="bg-blue-500 h-2 rounded-full" 
                          style={{ width: `${(statsData as any).data.phonePercentage}%` }}
                        ></div>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {(statsData as any).data.usersWithPhone?.toLocaleString()} of {(statsData as any).data.totalUsers?.toLocaleString()} users
                      </p>
                    </div>

                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span>Complete Names</span>
                        <span>{(statsData as any).data.namePercentage}%</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div 
                          className="bg-green-500 h-2 rounded-full" 
                          style={{ width: `${(statsData as any).data.namePercentage}%` }}
                        ></div>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {(statsData as any).data.usersWithName?.toLocaleString()} of {(statsData as any).data.totalUsers?.toLocaleString()} users
                      </p>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Quick Actions */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Quick Actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Button 
                  variant="outline" 
                  className="w-full justify-start"
                  onClick={() => window.open('/user-profiles', '_blank')}
                >
                  <Database className="h-4 w-4 mr-2" />
                  View User Profiles
                </Button>
                <Button 
                  variant="outline" 
                  className="w-full justify-start"
                  onClick={() => csvUrl && window.open(csvUrl, '_blank')}
                  disabled={!csvUrl}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Download CSV Data
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}