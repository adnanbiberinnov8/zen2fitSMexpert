import { useState, useEffect } from "react";
import { Settings as SettingsIcon, Database, Key, Shield, Bell, Palette, ShoppingCart, Copy, Check, Users, Plus, Trash2, Edit, Eye, EyeOff, Bot, FlaskConical, Building2, Upload, X, Link as LinkIcon, DollarSign, TrendingUp, Image, Video, UserCircle, Pencil, Loader2, Instagram, RefreshCw, Unlink, BookOpen, UserX } from "lucide-react";
import Brandbook from "./Brandbook";
import AgentConfigs from "./AgentConfigs";
import OptOuts from "./OptOuts";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  isActive: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

function UserManagementSection() {
  const { toast } = useToast();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isPasswordDialogOpen, setIsPasswordDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  
  const [newUser, setNewUser] = useState({ email: '', displayName: '', password: '', role: 'admin' });
  const [editUser, setEditUser] = useState({ email: '', displayName: '', role: 'admin', isActive: true, twoFactorEnabled: false });
  const [newPassword, setNewPassword] = useState('');

  const { data: usersData, isLoading } = useQuery<{ success: boolean; users: AdminUser[] }>({
    queryKey: ['/api/admin-users'],
  });

  const createUserMutation = useMutation({
    mutationFn: async (userData: typeof newUser) => {
      const res = await apiRequest('/api/admin-users', 'POST', userData);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin-users'] });
      setIsAddDialogOpen(false);
      setNewUser({ email: '', displayName: '', password: '', role: 'admin' });
      toast({ title: "User created successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to create user", description: error.message, variant: "destructive" });
    }
  });

  const updateUserMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: typeof editUser }) => {
      const res = await apiRequest(`/api/admin-users/${id}`, 'PATCH', data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin-users'] });
      setIsEditDialogOpen(false);
      setSelectedUser(null);
      toast({ title: "User updated successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to update user", description: error.message, variant: "destructive" });
    }
  });

  const updatePasswordMutation = useMutation({
    mutationFn: async ({ id, password }: { id: string; password: string }) => {
      const res = await apiRequest(`/api/admin-users/${id}/password`, 'PATCH', { password });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin-users'] });
      setIsPasswordDialogOpen(false);
      setSelectedUser(null);
      setNewPassword('');
      toast({ title: "Password updated successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to update password", description: error.message, variant: "destructive" });
    }
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest(`/api/admin-users/${id}`, 'DELETE', {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin-users'] });
      toast({ title: "User deleted successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to delete user", description: error.message, variant: "destructive" });
    }
  });

  const toggle2FAMutation = useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      const res = await apiRequest(`/api/admin-users/${id}/2fa`, 'PATCH', { enabled });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/admin-users'] });
      toast({ title: data.message || "2FA setting updated" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to update 2FA", description: error.message, variant: "destructive" });
    }
  });

  const handleEditClick = (user: AdminUser) => {
    setSelectedUser(user);
    setEditUser({ email: user.email, displayName: user.displayName, role: user.role, isActive: user.isActive, twoFactorEnabled: user.twoFactorEnabled });
    setIsEditDialogOpen(true);
  };

  const handlePasswordClick = (user: AdminUser) => {
    setSelectedUser(user);
    setNewPassword('');
    setIsPasswordDialogOpen(true);
  };

  const users = usersData?.users || [];

  return (
    <Card className="material-shadow-1 mb-6">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center">
          <Users className="h-5 w-5 mr-2" />
          User Management
        </CardTitle>
        <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" data-testid="button-add-user">
              <Plus className="h-4 w-4 mr-1" /> Add User
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add New User</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="new-email">Email</Label>
                <Input
                  id="new-email"
                  type="email"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  placeholder="user@example.com"
                  data-testid="input-new-email"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-name">Display Name</Label>
                <Input
                  id="new-name"
                  value={newUser.displayName}
                  onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })}
                  placeholder="John Doe"
                  data-testid="input-new-displayname"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-password">Password</Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    placeholder="Min 8 characters"
                    className="pr-10"
                    data-testid="input-new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-role">Role</Label>
                <Select value={newUser.role} onValueChange={(v) => setNewUser({ ...newUser, role: v })}>
                  <SelectTrigger data-testid="select-new-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="superadmin">Super Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button 
                onClick={() => createUserMutation.mutate(newUser)} 
                disabled={createUserMutation.isPending}
                className="w-full"
                data-testid="button-create-user"
              >
                {createUserMutation.isPending ? "Creating..." : "Create User"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          </div>
        ) : users.length === 0 ? (
          <p className="text-gray-500 text-center py-4">No users found</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 font-medium">Name</th>
                  <th className="text-left py-2 font-medium">Email</th>
                  <th className="text-left py-2 font-medium">Role</th>
                  <th className="text-left py-2 font-medium">Status</th>
                  <th className="text-left py-2 font-medium">2FA</th>
                  <th className="text-left py-2 font-medium">Last Login</th>
                  <th className="text-right py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-b" data-testid={`row-user-${user.id}`}>
                    <td className="py-3">{user.displayName}</td>
                    <td className="py-3">{user.email}</td>
                    <td className="py-3">
                      <Badge variant={user.role === 'superadmin' ? 'default' : 'outline'}>
                        {user.role}
                      </Badge>
                    </td>
                    <td className="py-3">
                      <Badge variant={user.isActive ? 'default' : 'secondary'} className={user.isActive ? 'bg-green-500' : ''}>
                        {user.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="py-3">
                      <Switch
                        checked={user.twoFactorEnabled}
                        onCheckedChange={(enabled) => toggle2FAMutation.mutate({ id: user.id, enabled })}
                        disabled={toggle2FAMutation.isPending}
                        data-testid={`switch-2fa-user-${user.id}`}
                      />
                    </td>
                    <td className="py-3 text-sm text-gray-500">
                      {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => handleEditClick(user)} data-testid={`button-edit-user-${user.id}`}>
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => handlePasswordClick(user)} data-testid={`button-password-user-${user.id}`}>
                          <Key className="h-4 w-4" />
                        </Button>
                        <Button 
                          variant="outline" 
                          size="sm" 
                          onClick={() => deleteUserMutation.mutate(user.id)}
                          disabled={deleteUserMutation.isPending}
                          data-testid={`button-delete-user-${user.id}`}
                        >
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Edit User Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="edit-email">Email</Label>
                <Input
                  id="edit-email"
                  type="email"
                  value={editUser.email}
                  onChange={(e) => setEditUser({ ...editUser, email: e.target.value })}
                  data-testid="input-edit-email"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-name">Display Name</Label>
                <Input
                  id="edit-name"
                  value={editUser.displayName}
                  onChange={(e) => setEditUser({ ...editUser, displayName: e.target.value })}
                  data-testid="input-edit-displayname"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-role">Role</Label>
                <Select value={editUser.role} onValueChange={(v) => setEditUser({ ...editUser, role: v })}>
                  <SelectTrigger data-testid="select-edit-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="superadmin">Super Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="edit-active">Active</Label>
                <Switch
                  id="edit-active"
                  checked={editUser.isActive}
                  onCheckedChange={(c) => setEditUser({ ...editUser, isActive: c })}
                  data-testid="switch-edit-active"
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="edit-2fa">Two-Factor Authentication</Label>
                  <p className="text-xs text-muted-foreground">Require email verification code on login</p>
                </div>
                <Switch
                  id="edit-2fa"
                  checked={editUser.twoFactorEnabled}
                  onCheckedChange={(c) => setEditUser({ ...editUser, twoFactorEnabled: c })}
                  data-testid="switch-edit-2fa"
                />
              </div>
              <Button
                onClick={() => selectedUser && updateUserMutation.mutate({ id: selectedUser.id, data: editUser })}
                disabled={updateUserMutation.isPending}
                className="w-full"
                data-testid="button-save-user"
              >
                {updateUserMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Change Password Dialog */}
        <Dialog open={isPasswordDialogOpen} onOpenChange={setIsPasswordDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Change Password</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <p className="text-sm text-gray-600">
                Changing password for: <strong>{selectedUser?.displayName}</strong>
              </p>
              <div className="space-y-2">
                <Label htmlFor="change-password">New Password</Label>
                <Input
                  id="change-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  data-testid="input-change-password"
                />
              </div>
              <Button 
                onClick={() => selectedUser && updatePasswordMutation.mutate({ id: selectedUser.id, password: newPassword })} 
                disabled={updatePasswordMutation.isPending || newPassword.length < 8}
                className="w-full"
                data-testid="button-update-password"
              >
                {updatePasswordMutation.isPending ? "Updating..." : "Update Password"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

function PixelIntegrationSection() {
  const [copied, setCopied] = useState<string | null>(null);
  const [showDisableDialog, setShowDisableDialog] = useState(false);
  const { toast } = useToast();
  const baseUrl = window.location.origin;

  const { data: pixelSetting } = useQuery<{ key: string; value: boolean | null }>({
    queryKey: ['/api/settings/pixel_enabled'],
  });

  const pixelEnabled = pixelSetting?.value !== false;

  const enablePixelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('/api/settings/pixel_enabled', 'PUT', { value: true });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/settings/pixel_enabled'] });
      toast({ title: "Pixel enabled", description: "E-commerce tracking is now active" });
    },
  });

  const disablePixelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('/api/settings/pixel/disable', 'POST', {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/settings/pixel_enabled'] });
      queryClient.invalidateQueries({ queryKey: ['/api/pixel/orders'] });
      queryClient.invalidateQueries({ queryKey: ['/api/pixel/carts'] });
      setShowDisableDialog(false);
      toast({ title: "Pixel disabled", description: "All orders, carts, and tracking data have been removed", variant: "destructive" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to disable pixel", description: error.message, variant: "destructive" });
    },
  });

  const handleToggle = (checked: boolean) => {
    if (checked) {
      enablePixelMutation.mutate();
    } else {
      setShowDisableDialog(true);
    }
  };

  const embedCode = `<!-- E-commerce Tracking Pixel -->
<script src="${baseUrl}/pixel.js" data-api-key="YOUR_API_KEY"></script>
<script>
  // Call this on your order confirmation page
  CDP.trackOrder({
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
    <>
    <AlertDialog open={showDisableDialog} onOpenChange={setShowDisableDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disable Pixel Tracking?</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently delete all orders, carts, pixel queue items, and unknown users data. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => disablePixelMutation.mutate()}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {disablePixelMutation.isPending ? "Deleting..." : "Disable & Delete Data"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <Card className="material-shadow-1 mb-6">
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span className="flex items-center">
            <ShoppingCart className="h-5 w-5 mr-2" />
            E-commerce Pixel Integration
          </span>
          <div className="flex items-center gap-3">
            <span className="text-sm font-normal text-muted-foreground">
              {pixelEnabled ? "Enabled" : "Disabled"}
            </span>
            <Switch
              checked={pixelEnabled}
              onCheckedChange={handleToggle}
              disabled={enablePixelMutation.isPending || disablePixelMutation.isPending}
            />
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {!pixelEnabled && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
            <h4 className="font-medium text-amber-800 mb-1">Pixel Tracking Disabled</h4>
            <p className="text-sm text-amber-700">
              E-commerce tracking is currently off. Enable it to start collecting order and cart data from your website.
            </p>
          </div>
        )}

        {pixelEnabled && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h4 className="font-medium text-blue-800 mb-2">What is the Tracking Pixel?</h4>
          <p className="text-sm text-blue-700">
            The tracking pixel collects order data from your e-commerce website and automatically
            maps orders to loyalty customers using email as the unique identifier.
          </p>
        </div>
        )}

        {pixelEnabled && (<>
        <div>
          <h4 className="font-medium mb-2">Step 1: Set Up API Key</h4>
          <p className="text-sm text-gray-600 mb-2">
            Add a secret called <code className="bg-gray-100 px-1 rounded">PIXEL_API_KEY</code> in
            your environment variables. Generate a random string (e.g., 32 characters) for security.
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
        </>)}
      </CardContent>
    </Card>
    </>
  );
}

interface AgentSettings {
  databaseMode: 'production' | 'test';
  testCollections: {
    segments: string;
    workflows: string;
    campaigns: string;
    templates: string;
  };
  updatedAt: string;
}

function AgentSettingsSection() {
  const { toast } = useToast();

  const { data: settingsData, isLoading } = useQuery<{ success: boolean; data: AgentSettings }>({
    queryKey: ['/api/agent-settings'],
  });

  const toggleModeMutation = useMutation({
    mutationFn: async (mode: 'production' | 'test') => {
      const res = await apiRequest('/api/agent-settings/database-mode', 'PUT', { mode });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/agent-settings'] });
      toast({
        title: `Switched to ${data.data.databaseMode} mode`,
        description: data.data.databaseMode === 'test'
          ? 'AI agents will now use test collections (test_segments, test_workflows, etc.)'
          : 'AI agents will now use production collections',
      });
    },
    onError: (error: any) => {
      toast({ title: "Failed to switch mode", description: error.message, variant: "destructive" });
    }
  });

  const currentMode = settingsData?.data?.databaseMode || 'production';
  const isTestMode = currentMode === 'test';

  const handleToggle = (checked: boolean) => {
    toggleModeMutation.mutate(checked ? 'test' : 'production');
  };

  return (
    <Card className="material-shadow-1 mb-6">
      <CardHeader>
        <CardTitle className="flex items-center">
          <Bot className="h-5 w-5 mr-2" />
          AI Agent Settings
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h4 className="font-medium text-blue-800 mb-2">Database Mode</h4>
          <p className="text-sm text-blue-700">
            Switch between production and test mode for AI agents. In test mode, agents use separate
            collections (test_segments, test_workflows, etc.) to avoid affecting production data.
          </p>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <FlaskConical className={`h-5 w-5 ${isTestMode ? 'text-amber-500' : 'text-gray-400'}`} />
            <div>
              <Label>Test Mode</Label>
              <p className="text-sm text-gray-600">
                {isTestMode
                  ? 'Agents are using test collections'
                  : 'Agents are using production collections'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant={isTestMode ? 'secondary' : 'default'}>
              {isTestMode ? 'TEST' : 'PRODUCTION'}
            </Badge>
            <Switch
              checked={isTestMode}
              onCheckedChange={handleToggle}
              disabled={isLoading || toggleModeMutation.isPending}
            />
          </div>
        </div>

        {isTestMode && (
          <>
            <Separator />
            <div>
              <Label className="text-sm font-medium mb-2 block">Test Collections</Label>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="bg-gray-50 p-2 rounded">
                  <span className="text-gray-500">Segments:</span>{' '}
                  <code className="text-amber-600">{settingsData?.data?.testCollections?.segments || 'test_segments'}</code>
                </div>
                <div className="bg-gray-50 p-2 rounded">
                  <span className="text-gray-500">Workflows:</span>{' '}
                  <code className="text-amber-600">{settingsData?.data?.testCollections?.workflows || 'test_workflows'}</code>
                </div>
                <div className="bg-gray-50 p-2 rounded">
                  <span className="text-gray-500">Campaigns:</span>{' '}
                  <code className="text-amber-600">{settingsData?.data?.testCollections?.campaigns || 'test_campaigns'}</code>
                </div>
                <div className="bg-gray-50 p-2 rounded">
                  <span className="text-gray-500">Templates:</span>{' '}
                  <code className="text-amber-600">{settingsData?.data?.testCollections?.templates || 'test_templates'}</code>
                </div>
              </div>
            </div>
          </>
        )}

        {settingsData?.data?.updatedAt && (
          <p className="text-xs text-gray-500">
            Last updated: {new Date(settingsData.data.updatedAt).toLocaleString()}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

interface BrandSettings {
  brandName: string;
  logoUrl: string;
  logoWidth: string;
  logoAlt: string;
  websiteUrl: string;
  footerLogoUrl: string;
  footerLogoWidth: number;
  contactEmail: string;
  contactPhone: string;
  fromEmail: string;
  fromName: string;
  companyName: string;
  companyAddress: string;
  slogan: string;
  consentText: string;
  termsUrl: string;
  termsText: string;
  privacyUrl: string;
  privacyText: string;
  loyaltyUrl: string;
  loyaltyText: string;
}

const DEFAULT_BRAND: BrandSettings = {
  brandName: "",
  logoUrl: "",
  logoWidth: "150px",
  logoAlt: "",
  websiteUrl: "",
  footerLogoUrl: "",
  footerLogoWidth: 111,
  contactEmail: "",
  contactPhone: "",
  fromEmail: "",
  fromName: "",
  companyName: "",
  companyAddress: "",
  slogan: "",
  consentText: "",
  termsUrl: "",
  termsText: "",
  privacyUrl: "",
  privacyText: "",
  loyaltyUrl: "",
  loyaltyText: "",
};

function BrandImageUpload({ label, value, onUploaded, onRemove, previewHeight = "60px" }: {
  label: string;
  value: string;
  onUploaded: (url: string) => void;
  onRemove: () => void;
  previewHeight?: string;
}) {
  const { toast } = useToast();
  const [uploading, setUploading] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlValue, setUrlValue] = useState("");

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Invalid file", description: "Please select an image file", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch("/api/image-library/upload", { method: "POST", body: formData });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      onUploaded(data.cdnUrl);
    } catch {
      toast({ title: "Upload failed", variant: "destructive" });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleUrlSubmit = () => {
    const trimmed = urlValue.trim();
    if (trimmed && (trimmed.startsWith("http://") || trimmed.startsWith("https://"))) {
      onUploaded(trimmed);
      setUrlValue("");
      setShowUrlInput(false);
    } else {
      toast({ title: "Invalid URL", description: "Enter a valid http:// or https:// URL", variant: "destructive" });
    }
  };

  return (
    <div>
      <Label>{label}</Label>
      {value ? (
        <div className="mt-1 flex items-center gap-3 p-3 border rounded-lg bg-muted/50">
          <img src={value} alt={label} style={{ maxHeight: previewHeight }} className="object-contain" />
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted-foreground truncate">{value}</p>
          </div>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-500 hover:text-red-700" onClick={onRemove}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : showUrlInput ? (
        <div className="mt-1 flex gap-2">
          <Input
            value={urlValue}
            onChange={(e) => setUrlValue(e.target.value)}
            placeholder="https://cdn.example.com/logo.png"
            onKeyDown={(e) => e.key === "Enter" && handleUrlSubmit()}
            className="flex-1"
          />
          <Button size="sm" onClick={handleUrlSubmit}>Use</Button>
          <Button size="sm" variant="ghost" onClick={() => { setShowUrlInput(false); setUrlValue(""); }}>Cancel</Button>
        </div>
      ) : (
        <div className="mt-1 flex gap-2">
          <label className="flex-1 flex items-center justify-center gap-2 h-20 border-2 border-dashed rounded-lg cursor-pointer hover:border-primary hover:bg-muted/50 transition-colors">
            {uploading ? (
              <span className="text-sm text-muted-foreground">Uploading...</span>
            ) : (
              <>
                <Upload className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Upload image</span>
              </>
            )}
            <input type="file" className="hidden" accept="image/*" onChange={handleUpload} disabled={uploading} />
          </label>
          <button
            type="button"
            onClick={() => setShowUrlInput(true)}
            className="flex items-center justify-center gap-1.5 px-4 h-20 border-2 border-dashed rounded-lg hover:border-primary hover:bg-muted/50 transition-colors text-sm text-muted-foreground"
          >
            <LinkIcon className="h-4 w-4" />
            CDN URL
          </button>
        </div>
      )}
    </div>
  );
}

function BrandSettingsSection() {
  const { toast } = useToast();
  const [brand, setBrand] = useState<BrandSettings | null>(null);

  const { isLoading, data: brandData } = useQuery<{ key: string; value: BrandSettings | null }>({
    queryKey: ["/api/settings/brand"],
    queryFn: async () => {
      const res = await fetch("/api/settings/brand");
      return res.json();
    },
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });

  const effectiveBrand = brand ?? (brandData?.value ? { ...DEFAULT_BRAND, ...brandData.value } : DEFAULT_BRAND);

  const saveMutation = useMutation({
    mutationFn: async (data: BrandSettings) => {
      await apiRequest("/api/settings/brand", "PUT", { value: data });
    },
    onSuccess: (_data, variables) => {
      queryClient.setQueryData(["/api/settings/brand"], { key: "brand", value: variables });
      toast({ title: "Brand settings saved" });
    },
    onError: () => {
      toast({ title: "Failed to save", variant: "destructive" });
    },
  });

  const update = (field: keyof BrandSettings, value: string | number) => {
    setBrand((prev) => ({ ...(prev ?? effectiveBrand), [field]: value }));
  };

  return (
    <Card className="material-shadow-1 mb-6">
      <CardHeader>
        <CardTitle className="flex items-center">
          <Building2 className="h-5 w-5 mr-2" />
          Brand Settings
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Configure your brand identity used in email headers, footers, and campaigns.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : (
          <>
            {/* Brand Identity */}
            <div>
              <h3 className="text-sm font-semibold mb-3">Brand Identity</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="brandName">Brand Name</Label>
                  <Input id="brandName" value={effectiveBrand.brandName} onChange={(e) => update("brandName", e.target.value)} placeholder="Your Brand" />
                </div>
                <div>
                  <Label htmlFor="slogan">Slogan / Tagline</Label>
                  <Input id="slogan" value={effectiveBrand.slogan} onChange={(e) => update("slogan", e.target.value)} placeholder="Your brand tagline" />
                </div>
              </div>
            </div>

            <Separator />

            {/* Logos */}
            <div>
              <h3 className="text-sm font-semibold mb-3">Logos</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <BrandImageUpload
                  label="Header Logo"
                  value={effectiveBrand.logoUrl}
                  onUploaded={(url) => update("logoUrl", url)}
                  onRemove={() => update("logoUrl", "")}
                />
                <div>
                  <Label htmlFor="logoWidth">Header Logo Width</Label>
                  <Input id="logoWidth" value={effectiveBrand.logoWidth} onChange={(e) => update("logoWidth", e.target.value)} placeholder="150px" />
                </div>
                <BrandImageUpload
                  label="Footer Logo"
                  value={effectiveBrand.footerLogoUrl}
                  onUploaded={(url) => update("footerLogoUrl", url)}
                  onRemove={() => update("footerLogoUrl", "")}
                />
                <div>
                  <Label htmlFor="footerLogoWidth">Footer Logo Width (px)</Label>
                  <Input id="footerLogoWidth" type="number" value={effectiveBrand.footerLogoWidth} onChange={(e) => update("footerLogoWidth", parseInt(e.target.value) || 111)} />
                </div>
              </div>
            </div>

            <Separator />

            {/* Contact & Sender */}
            <div>
              <h3 className="text-sm font-semibold mb-3">Contact & Sender</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="websiteUrl">Website URL</Label>
                  <Input id="websiteUrl" value={effectiveBrand.websiteUrl} onChange={(e) => update("websiteUrl", e.target.value)} placeholder="https://www.example.com" />
                </div>
                <div>
                  <Label htmlFor="contactEmail">Contact Email</Label>
                  <Input id="contactEmail" value={effectiveBrand.contactEmail} onChange={(e) => update("contactEmail", e.target.value)} placeholder="info@example.com" />
                </div>
                <div>
                  <Label htmlFor="contactPhone">Contact Phone</Label>
                  <Input id="contactPhone" value={effectiveBrand.contactPhone} onChange={(e) => update("contactPhone", e.target.value)} placeholder="+1 234 567 890" />
                </div>
                <div>
                  <Label htmlFor="fromEmail">Default From Email</Label>
                  <Input id="fromEmail" value={effectiveBrand.fromEmail} onChange={(e) => update("fromEmail", e.target.value)} placeholder="no-reply@example.com" />
                </div>
                <div>
                  <Label htmlFor="fromName">Default From Name</Label>
                  <Input id="fromName" value={effectiveBrand.fromName} onChange={(e) => update("fromName", e.target.value)} placeholder="Your Brand" />
                </div>
              </div>
            </div>

            <Separator />

            {/* Legal / Company */}
            <div>
              <h3 className="text-sm font-semibold mb-3">Company & Legal</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="companyName">Company Legal Name</Label>
                  <Input id="companyName" value={effectiveBrand.companyName} onChange={(e) => update("companyName", e.target.value)} placeholder="Company Inc." />
                </div>
                <div>
                  <Label htmlFor="companyAddress">Company Address</Label>
                  <Input id="companyAddress" value={effectiveBrand.companyAddress} onChange={(e) => update("companyAddress", e.target.value)} placeholder="123 Street, City, Country" />
                </div>
                <div>
                  <Label htmlFor="termsUrl">Terms & Conditions URL</Label>
                  <Input id="termsUrl" value={effectiveBrand.termsUrl} onChange={(e) => update("termsUrl", e.target.value)} placeholder="https://..." />
                </div>
                <div>
                  <Label htmlFor="termsText">Terms Link Text</Label>
                  <Input id="termsText" value={effectiveBrand.termsText} onChange={(e) => update("termsText", e.target.value)} placeholder="Terms & Conditions" />
                </div>
                <div>
                  <Label htmlFor="privacyUrl">Privacy Policy URL</Label>
                  <Input id="privacyUrl" value={effectiveBrand.privacyUrl} onChange={(e) => update("privacyUrl", e.target.value)} placeholder="https://..." />
                </div>
                <div>
                  <Label htmlFor="privacyText">Privacy Link Text</Label>
                  <Input id="privacyText" value={effectiveBrand.privacyText} onChange={(e) => update("privacyText", e.target.value)} placeholder="Privacy Policy" />
                </div>
                <div>
                  <Label htmlFor="loyaltyUrl">Loyalty Terms URL</Label>
                  <Input id="loyaltyUrl" value={effectiveBrand.loyaltyUrl} onChange={(e) => update("loyaltyUrl", e.target.value)} placeholder="https://..." />
                </div>
                <div>
                  <Label htmlFor="loyaltyText">Loyalty Link Text</Label>
                  <Input id="loyaltyText" value={effectiveBrand.loyaltyText} onChange={(e) => update("loyaltyText", e.target.value)} placeholder="Loyalty Program Terms" />
                </div>
              </div>
              <div className="mt-4">
                <Label htmlFor="consentText">Email Consent Text (footer)</Label>
                <Textarea id="consentText" value={effectiveBrand.consentText} onChange={(e) => update("consentText", e.target.value)} placeholder="You received this email because..." rows={3} />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button onClick={() => saveMutation.mutate(effectiveBrand)} disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving..." : "Save Brand Settings"}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function CostsSection() {
  const [days, setDays] = useState("30");

  const { data, isLoading } = useQuery<{
    success: boolean;
    data: {
      totalTokens: number;
      totalCostDollars: number;
      tokenRate: string;
      ai: { requests: number; apiTokens: number; costDollars: number; tokens: number };
      falAi: {
        totalImages: number;
        costDollars: number;
        tokens: number;
        breakdown: Array<{ model: string; count: number; costPerUnit: number; totalCostDollars: number; tokens: number }>;
      };
      period: { startDate: string; endDate: string };
    };
  }>({
    queryKey: ['/api/agent-usage/summary', days],
    queryFn: async () => {
      const res = await fetch(`/api/agent-usage/summary?days=${days}`);
      return res.json();
    },
  });

  const summary = data?.data;

  const formatModel = (model: string) => {
    const names: Record<string, string> = {
      'fal-ai/nano-banana-2': 'Nano Banana 2',
      'fal-ai/flux-pro/v1.1': 'Flux Pro v1.1',
      'fal-ai/leffa': 'Leffa (Try-On)',
      'fal-ai/kling-video/v3/standard/text-to-video': 'Kling V3 (Text→Video)',
      'fal-ai/kling-video/v3/standard/image-to-video': 'Kling V3 (Img→Video)',
    };
    return names[model] || model;
  };

  return (
    <Card className="material-shadow-1 mb-6">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center">
            <TrendingUp className="h-5 w-5 mr-2" />
            AI Token Usage
          </CardTitle>
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger className="w-[140px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading usage data...</p>
        ) : !summary ? (
          <p className="text-sm text-muted-foreground">No usage data available</p>
        ) : (
          <>
            {/* Total Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-lg border p-4 text-center">
                <p className="text-sm text-muted-foreground">Total Tokens Used</p>
                <p className="text-2xl font-bold">{summary.totalTokens.toFixed(1)}</p>
                <p className="text-xs text-muted-foreground mt-1">Last {days} days</p>
              </div>
              <div className="rounded-lg border p-4 text-center">
                <p className="text-sm text-muted-foreground">AI Agent Tokens</p>
                <p className="text-2xl font-bold">{summary.ai.tokens.toFixed(1)}</p>
                <p className="text-xs text-muted-foreground mt-1">{summary.ai.requests} requests</p>
              </div>
              <div className="rounded-lg border p-4 text-center">
                <p className="text-sm text-muted-foreground">Media Tokens</p>
                <p className="text-2xl font-bold">{summary.falAi.tokens.toFixed(1)}</p>
                <p className="text-xs text-muted-foreground mt-1">{summary.falAi.totalImages} generated</p>
              </div>
            </div>

            <Separator />

            {/* AI Agents */}
            <div>
              <h4 className="text-sm font-semibold flex items-center gap-2 mb-3">
                <Bot className="h-4 w-4" />
                AI Agents (Anthropic)
              </h4>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Requests</p>
                  <p className="font-medium">{summary.ai.requests}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">API Tokens</p>
                  <p className="font-medium">{summary.ai.apiTokens.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Tokens Used</p>
                  <p className="font-medium">{summary.ai.tokens.toFixed(1)}</p>
                </div>
              </div>
            </div>

            <Separator />

            {/* fal.ai */}
            <div>
              <h4 className="text-sm font-semibold flex items-center gap-2 mb-3">
                <Image className="h-4 w-4" />
                Image & Video Generation (fal.ai)
              </h4>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3">
                <div>
                  <p className="text-xs text-muted-foreground">Total Generated</p>
                  <p className="font-medium">{summary.falAi.totalImages}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Tokens Used</p>
                  <p className="font-medium">{summary.falAi.tokens.toFixed(1)}</p>
                </div>
              </div>
              {summary.falAi.breakdown.length > 0 && (
                <div className="rounded-lg border overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="text-left px-3 py-2 font-medium">Model</th>
                        <th className="text-right px-3 py-2 font-medium">Count</th>
                        <th className="text-right px-3 py-2 font-medium">Tokens/Unit</th>
                        <th className="text-right px-3 py-2 font-medium">Total Tokens</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.falAi.breakdown.map((row) => (
                        <tr key={row.model} className="border-t">
                          <td className="px-3 py-2">{formatModel(row.model)}</td>
                          <td className="text-right px-3 py-2">{row.count}</td>
                          <td className="text-right px-3 py-2">{(row.costPerUnit * 4).toFixed(2)}</td>
                          <td className="text-right px-3 py-2">{row.tokens.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

interface HumanModel {
  id: string;
  name: string;
  gender: string;
  imageUrl: string;
  isActive: boolean;
}

function HumanModelsSection() {
  const { toast } = useToast();
  const [uploading, setUploading] = useState(false);
  const [editingModel, setEditingModel] = useState<HumanModel | null>(null);
  const [editName, setEditName] = useState("");
  const [editGender, setEditGender] = useState("female");

  const { data, refetch } = useQuery<{ success: boolean; data: HumanModel[] }>({
    queryKey: ["/api/human-models"],
    queryFn: async () => {
      const res = await fetch("/api/human-models");
      return res.json();
    },
  });

  const models = (data?.data || []).filter(m => m.isActive);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const formData = new FormData();
        formData.append("image", file);
        formData.append("name", file.name.replace(/\.[^.]+$/, ""));
        formData.append("gender", "female");
        await fetch("/api/human-models/upload", { method: "POST", body: formData, credentials: "include" });
      }
      refetch();
      toast({ title: "Model(s) uploaded" });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleDelete = async (modelId: string) => {
    await fetch(`/api/human-models/${modelId}`, { method: "DELETE", credentials: "include" });
    refetch();
    toast({ title: "Model removed" });
  };

  const handleEditSave = async () => {
    if (!editingModel) return;
    await fetch(`/api/human-models/${editingModel.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name: editName, gender: editGender }),
    });
    setEditingModel(null);
    refetch();
    toast({ title: "Model updated" });
  };

  return (
    <Card className="material-shadow-1 mb-6">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center">
            <UserCircle className="h-5 w-5 mr-2" />
            Human Models
          </CardTitle>
          <label>
            <input type="file" accept="image/*" multiple className="hidden" onChange={handleUpload} />
            <Button size="sm" variant="outline" asChild disabled={uploading}>
              <span>
                {uploading ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Upload className="w-3.5 h-3.5 mr-1" />}
                Upload
              </span>
            </Button>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          Upload model photos used as reference in AI-generated images. Assign them to agents in Agent Configs.
        </p>
      </CardHeader>
      <CardContent>
        {models.length === 0 ? (
          <div className="text-center py-8 border-2 border-dashed rounded-lg">
            <UserCircle className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm text-muted-foreground mb-3">No models yet</p>
            <label>
              <input type="file" accept="image/*" multiple className="hidden" onChange={handleUpload} />
              <Button size="sm" variant="outline" asChild>
                <span><Upload className="w-3.5 h-3.5 mr-1" /> Upload Models</span>
              </Button>
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
            {models.map((model) => (
              <div key={model.id} className="relative group rounded-lg overflow-hidden border">
                <img src={model.imageUrl} alt={model.name} className="w-full aspect-[3/4] object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />
                <div className="absolute bottom-0 left-0 right-0 p-2">
                  <p className="text-white text-xs font-medium truncate">{model.name}</p>
                  <p className="text-white/70 text-[10px]">{model.gender}</p>
                </div>
                <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition">
                  <button
                    onClick={() => { setEditingModel(model); setEditName(model.name); setEditGender(model.gender); }}
                    className="w-6 h-6 rounded-full bg-black/50 hover:bg-black/70 flex items-center justify-center"
                  >
                    <Pencil className="w-3 h-3 text-white" />
                  </button>
                  <button
                    onClick={() => handleDelete(model.id)}
                    className="w-6 h-6 rounded-full bg-red-500/70 hover:bg-red-500 flex items-center justify-center"
                  >
                    <Trash2 className="w-3 h-3 text-white" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {editingModel && (
          <Dialog open={!!editingModel} onOpenChange={(open) => !open && setEditingModel(null)}>
            <DialogContent className="max-w-sm">
              <DialogHeader><DialogTitle>Edit Model</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <img src={editingModel.imageUrl} alt={editingModel.name} className="w-full aspect-[3/4] object-cover rounded-lg" />
                <div>
                  <Label>Name</Label>
                  <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                </div>
                <div>
                  <Label>Gender</Label>
                  <Select value={editGender} onValueChange={setEditGender}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="female">Female</SelectItem>
                      <SelectItem value="male">Male</SelectItem>
                      <SelectItem value="unisex">Unisex</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button onClick={handleEditSave} className="w-full">Save</Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </CardContent>
    </Card>
  );
}

interface InstagramConnection {
  id: string;
  instagramUserId: string;
  instagramUsername: string | null;
  profilePictureUrl: string | null;
  tokenExpiresAt: string;
  isActive: boolean;
  lastRefreshedAt: string | null;
  createdAt: string;
}

function InstagramConnectionSection() {
  const { toast } = useToast();

  // Check URL params for OAuth result
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('instagram_connected') === 'true') {
      toast({ title: "Instagram connected successfully" });
      window.history.replaceState({}, '', '/settings');
    } else if (params.get('instagram_error')) {
      toast({ title: "Instagram connection failed", description: params.get('instagram_error') || undefined, variant: "destructive" });
      window.history.replaceState({}, '', '/settings');
    }
  }, []);

  const { data: connectionsData, isLoading } = useQuery<{ connections: InstagramConnection[] }>({
    queryKey: ['/api/instagram/connections'],
  });

  const { data: statusData } = useQuery<{ configured: boolean }>({
    queryKey: ['/api/instagram/status'],
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('/api/instagram/auth-url', 'GET');
      return res.json();
    },
    onSuccess: (data: { url: string }) => {
      window.location.href = data.url;
    },
    onError: (error: any) => {
      toast({ title: "Failed to start Instagram auth", description: error.message, variant: "destructive" });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest(`/api/instagram/connections/${id}`, 'DELETE');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/instagram/connections'] });
      toast({ title: "Instagram account disconnected" });
    },
  });

  const refreshMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest(`/api/instagram/connections/${id}/refresh`, 'POST');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/instagram/connections'] });
      toast({ title: "Token refreshed successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to refresh token", description: error.message, variant: "destructive" });
    },
  });

  const connections = connectionsData?.connections?.filter(c => c.isActive) || [];
  const isConfigured = statusData?.configured ?? false;

  const getTokenStatus = (expiresAt: string) => {
    const expires = new Date(expiresAt);
    const now = new Date();
    const daysLeft = Math.floor((expires.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    if (daysLeft < 0) return { label: 'Expired', variant: 'destructive' as const };
    if (daysLeft < 7) return { label: `${daysLeft}d left`, variant: 'destructive' as const };
    if (daysLeft < 30) return { label: `${daysLeft}d left`, variant: 'secondary' as const };
    return { label: `${daysLeft}d left`, variant: 'outline' as const };
  };

  return (
    <Card className="material-shadow-1 mb-6">
      <CardHeader>
        <CardTitle className="flex items-center">
          <Instagram className="h-5 w-5 mr-2" />
          Instagram Connection
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isConfigured && (
          <div className="p-3 rounded-lg bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm">
            Instagram App credentials not configured. Set INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET environment variables.
          </div>
        )}

        {connections.length > 0 && (
          <div className="space-y-3">
            {connections.map((conn) => {
              const tokenStatus = getTokenStatus(conn.tokenExpiresAt);
              return (
                <div key={conn.id} className="flex items-center justify-between p-3 rounded-lg border">
                  <div className="flex items-center gap-3">
                    {conn.profilePictureUrl ? (
                      <img src={conn.profilePictureUrl} alt="" className="w-10 h-10 rounded-full" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
                        <Instagram className="h-5 w-5 text-white" />
                      </div>
                    )}
                    <div>
                      <p className="font-medium">@{conn.instagramUsername || conn.instagramUserId}</p>
                      <div className="flex items-center gap-2">
                        <Badge variant={tokenStatus.variant}>{tokenStatus.label}</Badge>
                        {conn.lastRefreshedAt && (
                          <span className="text-xs text-muted-foreground">
                            Refreshed {new Date(conn.lastRefreshedAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => refreshMutation.mutate(conn.id)}
                      disabled={refreshMutation.isPending}
                    >
                      <RefreshCw className={`h-4 w-4 ${refreshMutation.isPending ? 'animate-spin' : ''}`} />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => disconnectMutation.mutate(conn.id)}
                      disabled={disconnectMutation.isPending}
                    >
                      <Unlink className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Button
          onClick={() => connectMutation.mutate()}
          disabled={!isConfigured || connectMutation.isPending}
          className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700"
        >
          <Instagram className="h-4 w-4 mr-2" />
          {connections.length > 0 ? 'Connect Another Account' : 'Connect Instagram'}
        </Button>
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

      <main className="p-6 w-full">
        <Tabs defaultValue="general" className="mb-6">
          <TabsList>
            <TabsTrigger value="general"><SettingsIcon className="w-4 h-4 mr-1.5" />General</TabsTrigger>
            <TabsTrigger value="brandbook"><BookOpen className="w-4 h-4 mr-1.5" />Brandbook</TabsTrigger>
            <TabsTrigger value="agents"><Bot className="w-4 h-4 mr-1.5" />Agent Configs</TabsTrigger>
            <TabsTrigger value="optouts"><UserX className="w-4 h-4 mr-1.5" />Opt Outs</TabsTrigger>
          </TabsList>

          <TabsContent value="general">
        {/* Brand Settings */}
        <BrandSettingsSection />

        {/* User Management */}
        <UserManagementSection />

        {/* AI Agent Settings */}
        <AgentSettingsSection />

        {/* AI Costs & Usage */}
        <CostsSection />

        {/* Human Models */}
        <HumanModelsSection />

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
              <Label htmlFor="dbUrl">PostgreSQL Connection URL</Label>
              <Input
                id="dbUrl"
                type="password"
                placeholder="postgresql://..."
                value={settings.mongoUri}
                onChange={(e) => updateSetting('mongoUri', e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1">
                Your PostgreSQL connection string (DATABASE_URL)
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

        {/* Instagram Connection */}
        <InstagramConnectionSection />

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
                <p className="text-sm font-medium">PostgreSQL (Drizzle ORM)</p>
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

        {/* Onboarding */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5" />
              Product Tour
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-3">
              Replay the interactive product tour to explore all CDP features.
            </p>
            <Button
              variant="outline"
              onClick={async () => {
                await fetch("/api/settings/onboarding_completed", {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  credentials: "include",
                  body: JSON.stringify({ value: false }),
                });
                queryClient.invalidateQueries({ queryKey: ["/api/settings/onboarding_completed"] });
                toast({ title: "Product tour restarted", description: "The guided tour will start now." });
                window.location.href = "/";
              }}
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Restart Product Tour
            </Button>
          </CardContent>
        </Card>

        {/* Save Button */}
        <div className="flex justify-end">
          <Button onClick={handleSave} className="px-8">
            <SettingsIcon className="h-4 w-4 mr-2" />
            Save Settings
          </Button>
        </div>
          </TabsContent>

          <TabsContent value="brandbook">
            <Brandbook embedded />
          </TabsContent>

          <TabsContent value="agents">
            <AgentConfigs embedded />
          </TabsContent>

          <TabsContent value="optouts">
            <OptOuts embedded />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
