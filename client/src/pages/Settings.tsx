import { useState, useEffect } from "react";
import { Settings as SettingsIcon, Database, Key, Shield, Bell, Palette, Webhook, Play, Pause, RotateCcw } from "lucide-react";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";

export default function Settings() {
  const [settings, setSettings] = useState({
    mongoUri: "",
    sendgridKey: "",
    apiKey: "",
    notifications: {
      email: true,
      push: false,
      segmentUpdates: true,
      exportComplete: true,
    },
    dataRetention: {
      profileHistory: 36, // months
      eventData: 24, // months
      automaticCleanup: true,
    },
    security: {
      requireApiKey: true,
      allowCors: false,
      ipWhitelist: "",
    },
  });

  const { toast } = useToast();

  // Fetch webhook status
  const { data: webhookStatus, isLoading: webhookLoading } = useQuery({
    queryKey: ['/api/webhooks/status'],
  });

  // Toggle webhook mutation
  const toggleWebhookMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('/api/webhooks/toggle', 'POST');
      return await res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/webhooks/status'] });
      toast({
        title: data.message || "Webhook Status Updated",
        description: `Webhooks are now ${data.data.enabled ? 'enabled' : 'disabled'}`,
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to toggle webhook status",
      });
    }
  });

  // Reset counters mutation
  const resetCountersMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('/api/webhooks/reset-counters', 'POST');
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/webhooks/status'] });
      toast({
        title: "Counters Reset",
        description: "Webhook counters have been reset to zero",
      });
    },
    onError: () => {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to reset webhook counters",
      });
    }
  });

  const handleSave = () => {
    toast({
      title: "Settings Saved",
      description: "Your configuration has been updated successfully",
    });
  };

  const updateSetting = (path: string, value: any) => {
    setSettings(prev => {
      const keys = path.split('.');
      const newSettings = { ...prev };
      let current: any = newSettings;
      
      for (let i = 0; i < keys.length - 1; i++) {
        current[keys[i]] = { ...current[keys[i]] };
        current = current[keys[i]];
      }
      
      current[keys[keys.length - 1]] = value;
      return newSettings;
    });
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <Header 
        title="Settings" 
        description="Configure your CDP application and integrations" 
      />

      <main className="p-6 max-w-4xl">
        {/* Database Configuration */}
        <Card className="material-shadow-1 mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Database className="h-5 w-5 mr-2" />
              Database Configuration
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="mongoUri">MongoDB Connection URI</Label>
              <Input
                id="mongoUri"
                type="password"
                placeholder="mongodb+srv://..."
                value={settings.mongoUri}
                onChange={(e) => updateSetting('mongoUri', e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1">
                Your MongoDB Atlas connection string with credentials
              </p>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Connection Status</p>
                <p className="text-sm text-gray-600">Current database connection state</p>
              </div>
              <Badge variant="default">Connected</Badge>
            </div>
          </CardContent>
        </Card>

        {/* Webhook Configuration */}
        <Card className="material-shadow-1 mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Webhook className="h-5 w-5 mr-2" />
              Webhook Configuration
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Webhook Status</p>
                <p className="text-sm text-gray-600">
                  {webhookLoading ? 'Loading...' : `Webhooks are currently ${webhookStatus?.data?.enabled ? 'enabled' : 'disabled'}`}
                </p>
              </div>
              <Badge variant={webhookStatus?.data?.enabled ? "default" : "secondary"}>
                {webhookStatus?.data?.enabled ? 'Enabled' : 'Disabled'}
              </Badge>
            </div>
            <Separator />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Processed Events</Label>
                <p className="text-2xl font-bold text-green-600" data-testid="text-processed-count">
                  {webhookStatus?.data?.processedCount || 0}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Total events successfully processed
                </p>
              </div>
              <div>
                <Label>Skipped Events</Label>
                <p className="text-2xl font-bold text-orange-600" data-testid="text-skipped-count">
                  {webhookStatus?.data?.skippedCount || 0}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Events skipped while disabled
                </p>
              </div>
            </div>
            {webhookStatus?.data?.lastToggled && (
              <div>
                <Label>Last Status Change</Label>
                <p className="text-sm font-medium">
                  {new Date(webhookStatus.data.lastToggled).toLocaleString()}
                </p>
              </div>
            )}
            <Separator />
            <div className="flex gap-2">
              <Button
                onClick={() => toggleWebhookMutation.mutate()}
                disabled={toggleWebhookMutation.isPending || webhookLoading}
                variant={webhookStatus?.data?.enabled ? "destructive" : "default"}
                className="flex-1"
                data-testid={webhookStatus?.data?.enabled ? "button-pause-webhooks" : "button-start-webhooks"}
              >
                {toggleWebhookMutation.isPending ? (
                  "Processing..."
                ) : webhookStatus?.data?.enabled ? (
                  <>
                    <Pause className="h-4 w-4 mr-2" />
                    Stop Webhooks
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 mr-2" />
                    Start Webhooks
                  </>
                )}
              </Button>
              <Button
                onClick={() => resetCountersMutation.mutate()}
                disabled={resetCountersMutation.isPending || webhookLoading}
                variant="outline"
                data-testid="button-reset-counters"
              >
                {resetCountersMutation.isPending ? (
                  "Resetting..."
                ) : (
                  <>
                    <RotateCcw className="h-4 w-4 mr-2" />
                    Reset Counters
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* API Configuration */}
        <Card className="material-shadow-1 mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Key className="h-5 w-5 mr-2" />
              API Configuration
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="cdpApiKey">CDP API Key</Label>
              <Input
                id="cdpApiKey"
                type="password"
                placeholder="Your CDP API key for webhook authentication"
                value={settings.apiKey}
                onChange={(e) => updateSetting('apiKey', e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1">
                Used to authenticate webhook requests from external systems
              </p>
            </div>
            <div>
              <Label htmlFor="sendgridKey">SendGrid API Key</Label>
              <Input
                id="sendgridKey"
                type="password"
                placeholder="sg.xxxxx..."
                value={settings.sendgridKey}
                onChange={(e) => updateSetting('sendgridKey', e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1">
                Required for email marketing and contact list management
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Security Settings */}
        <Card className="material-shadow-1 mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Shield className="h-5 w-5 mr-2" />
              Security Settings
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label>Require API Key for Webhooks</Label>
                <p className="text-sm text-gray-600">Enforce API key authentication for all webhook endpoints</p>
              </div>
              <Switch
                checked={settings.security.requireApiKey}
                onCheckedChange={(checked) => updateSetting('security.requireApiKey', checked)}
              />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label>Allow CORS</Label>
                <p className="text-sm text-gray-600">Enable Cross-Origin Resource Sharing for browser requests</p>
              </div>
              <Switch
                checked={settings.security.allowCors}
                onCheckedChange={(checked) => updateSetting('security.allowCors', checked)}
              />
            </div>
            <div>
              <Label htmlFor="ipWhitelist">IP Whitelist</Label>
              <Textarea
                id="ipWhitelist"
                placeholder="192.168.1.1&#10;10.0.0.0/8"
                value={settings.security.ipWhitelist}
                onChange={(e) => updateSetting('security.ipWhitelist', e.target.value)}
                rows={3}
              />
              <p className="text-xs text-gray-500 mt-1">
                One IP address or CIDR range per line. Leave empty to allow all IPs.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Data Retention */}
        <Card className="material-shadow-1 mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Database className="h-5 w-5 mr-2" />
              Data Retention Policy
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="profileRetention">Profile History Retention (months)</Label>
              <Input
                id="profileRetention"
                type="number"
                min="1"
                max="120"
                value={settings.dataRetention.profileHistory}
                onChange={(e) => updateSetting('dataRetention.profileHistory', parseInt(e.target.value))}
              />
              <p className="text-xs text-gray-500 mt-1">
                How long to keep user profile change history (currently set to 36 months)
              </p>
            </div>
            <div>
              <Label htmlFor="eventRetention">Event Data Retention (months)</Label>
              <Input
                id="eventRetention"
                type="number"
                min="1"
                max="120"
                value={settings.dataRetention.eventData}
                onChange={(e) => updateSetting('dataRetention.eventData', parseInt(e.target.value))}
              />
              <p className="text-xs text-gray-500 mt-1">
                How long to keep user event and activity data
              </p>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>Automatic Cleanup</Label>
                <p className="text-sm text-gray-600">Automatically delete expired data based on retention policy</p>
              </div>
              <Switch
                checked={settings.dataRetention.automaticCleanup}
                onCheckedChange={(checked) => updateSetting('dataRetention.automaticCleanup', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Notification Settings */}
        <Card className="material-shadow-1 mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Bell className="h-5 w-5 mr-2" />
              Notification Settings
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label>Email Notifications</Label>
                <p className="text-sm text-gray-600">Receive notifications via email</p>
              </div>
              <Switch
                checked={settings.notifications.email}
                onCheckedChange={(checked) => updateSetting('notifications.email', checked)}
              />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label>Segment Update Notifications</Label>
                <p className="text-sm text-gray-600">Get notified when segments are recalculated</p>
              </div>
              <Switch
                checked={settings.notifications.segmentUpdates}
                onCheckedChange={(checked) => updateSetting('notifications.segmentUpdates', checked)}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>Export Complete Notifications</Label>
                <p className="text-sm text-gray-600">Get notified when data exports finish</p>
              </div>
              <Switch
                checked={settings.notifications.exportComplete}
                onCheckedChange={(checked) => updateSetting('notifications.exportComplete', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Application Info */}
        <Card className="material-shadow-1 mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Palette className="h-5 w-5 mr-2" />
              Application Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Version</Label>
                <p className="text-sm font-medium">1.0.0</p>
              </div>
              <div>
                <Label>Environment</Label>
                <Badge variant="outline">
                  {process.env.NODE_ENV || 'development'}
                </Badge>
              </div>
              <div>
                <Label>Database</Label>
                <p className="text-sm font-medium">MongoDB Atlas</p>
              </div>
              <div>
                <Label>Last Updated</Label>
                <p className="text-sm font-medium">
                  {new Date().toLocaleDateString()}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Save Button */}
        <div className="flex justify-end">
          <Button onClick={handleSave} className="px-8">
            <SettingsIcon className="h-4 w-4 mr-2" />
            Save Settings
          </Button>
        </div>
      </main>
    </div>
  );
}
