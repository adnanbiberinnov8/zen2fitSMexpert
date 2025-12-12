import { useState } from "react";
import { Settings as SettingsIcon, Database, Key, Shield, Bell, Palette, ShoppingCart, Copy, Check } from "lucide-react";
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

function PixelIntegrationSection() {
  const [copied, setCopied] = useState<string | null>(null);
  const baseUrl = window.location.origin;
  
  const embedCode = `<!-- E-commerce Tracking Pixel -->
<script src="${baseUrl}/pixel.js" data-api-key="YOUR_API_KEY"></script>
<script>
  // Call this on your order confirmation page
  TTCDP.trackOrder({
    email: "customer@example.com",
    orderId: "ORD-12345",
    totalPrice: 149.99,
    discount: 10.00,
    quantity: 3,
    currency: "EUR",
    country: "RS",
    items: [
      { sku: "PROD-1", name: "Product Name", price: 49.99, quantity: 2 }
    ],
    dateTime: new Date().toISOString(),
    coupons: ["SAVE10"]
  });
</script>`;

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <Card className="material-shadow-1 mb-6">
      <CardHeader>
        <CardTitle className="flex items-center">
          <ShoppingCart className="h-5 w-5 mr-2" />
          E-commerce Pixel Integration
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h4 className="font-medium text-blue-800 mb-2">What is the Tracking Pixel?</h4>
          <p className="text-sm text-blue-700">
            The tracking pixel collects order data from your e-commerce website and automatically 
            maps orders to loyalty customers using email as the unique identifier.
          </p>
        </div>

        <div>
          <h4 className="font-medium mb-2">Step 1: Set Up API Key</h4>
          <p className="text-sm text-gray-600 mb-2">
            Add a secret called <code className="bg-gray-100 px-1 rounded">PIXEL_API_KEY</code> in 
            Replit's Secrets tab. Generate a random string (e.g., 32 characters) for security.
          </p>
          <div className="bg-gray-100 p-3 rounded-lg">
            <code className="text-sm">PIXEL_API_KEY=your-secret-key-here</code>
          </div>
        </div>

        <div>
          <h4 className="font-medium mb-2">Step 2: Pixel Script URL</h4>
          <div className="flex items-center gap-2">
            <Input value={`${baseUrl}/pixel.js`} readOnly className="font-mono text-sm" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => copyToClipboard(`${baseUrl}/pixel.js`, 'url')}
              data-testid="button-copy-pixel-url"
            >
              {copied === 'url' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        <div>
          <h4 className="font-medium mb-2">Step 3: Embed Code</h4>
          <p className="text-sm text-gray-600 mb-2">
            Add this code to your order confirmation page. Replace <code className="bg-gray-100 px-1 rounded">YOUR_API_KEY</code> with 
            your actual API key and populate the order data dynamically.
          </p>
          <div className="relative">
            <pre className="bg-gray-900 text-green-400 p-4 rounded-lg text-xs overflow-x-auto max-h-64">
              {embedCode}
            </pre>
            <Button
              variant="secondary"
              size="sm"
              className="absolute top-2 right-2"
              onClick={() => copyToClipboard(embedCode, 'code')}
              data-testid="button-copy-embed-code"
            >
              {copied === 'code' ? <Check className="h-4 w-4 mr-1" /> : <Copy className="h-4 w-4 mr-1" />}
              {copied === 'code' ? 'Copied!' : 'Copy'}
            </Button>
          </div>
        </div>

        <div>
          <h4 className="font-medium mb-2">Order Fields Reference</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 font-medium">Field</th>
                  <th className="text-left py-2 font-medium">Type</th>
                  <th className="text-left py-2 font-medium">Required</th>
                  <th className="text-left py-2 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="text-gray-600">
                <tr className="border-b"><td className="py-2 font-mono">email</td><td>string</td><td>Yes</td><td>Customer email (links to loyalty)</td></tr>
                <tr className="border-b"><td className="py-2 font-mono">orderId</td><td>string</td><td>Yes</td><td>Unique order ID from your shop</td></tr>
                <tr className="border-b"><td className="py-2 font-mono">totalPrice</td><td>number</td><td>Yes</td><td>Final order total</td></tr>
                <tr className="border-b"><td className="py-2 font-mono">discount</td><td>number</td><td>No</td><td>Total discount applied</td></tr>
                <tr className="border-b"><td className="py-2 font-mono">quantity</td><td>number</td><td>Yes</td><td>Total items count</td></tr>
                <tr className="border-b"><td className="py-2 font-mono">currency</td><td>string</td><td>No</td><td>3-letter code (EUR, USD)</td></tr>
                <tr className="border-b"><td className="py-2 font-mono">country</td><td>string</td><td>Yes</td><td>2-letter country code</td></tr>
                <tr className="border-b"><td className="py-2 font-mono">items</td><td>array</td><td>No</td><td>Product details</td></tr>
                <tr className="border-b"><td className="py-2 font-mono">dateTime</td><td>string</td><td>No</td><td>ISO timestamp</td></tr>
                <tr><td className="py-2 font-mono">coupons</td><td>array</td><td>No</td><td>Applied coupon codes</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h4 className="font-medium mb-2">API Endpoint</h4>
          <p className="text-sm text-gray-600 mb-2">
            For direct API integration without the pixel, POST orders to:
          </p>
          <div className="flex items-center gap-2">
            <Input value={`${baseUrl}/api/pixel/orders`} readOnly className="font-mono text-sm" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => copyToClipboard(`${baseUrl}/api/pixel/orders`, 'api')}
              data-testid="button-copy-api-url"
            >
              {copied === 'api' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Include <code className="bg-gray-100 px-1 rounded">X-API-Key: YOUR_API_KEY</code> header for authentication.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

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

        {/* Pixel Integration */}
        <PixelIntegrationSection />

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
