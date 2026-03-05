import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { Search, Plus, Pencil, Trash2, Save, Users, Loader2, Upload, Settings2 } from "lucide-react";
import { useLocation } from "wouter";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface User {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  userType: string;
  status: string;
  country?: string;
  city?: string;
  language?: string;
  source?: string;
  consentEmail?: boolean;
  consentSms?: boolean;
  createdAt?: string;
  customFields?: Record<string, any>;
}

const LIMIT = 50;

const emptyUser = {
  email: "",
  firstName: "",
  lastName: "",
  phone: "",
  userType: "cold" as string,
  status: "active" as string,
  country: "",
  city: "",
  language: "",
  consentEmail: false,
  consentSms: false,
};

export default function Dashboard() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showCustomFieldsDialog, setShowCustomFieldsDialog] = useState(false);
  const [formData, setFormData] = useState(emptyUser);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState("text");
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Custom field definitions
  const { data: customFieldDefs } = useQuery<{ key: string; value: any }>({
    queryKey: ["/api/settings/custom_field_definitions"],
    queryFn: async () => {
      const res = await fetch("/api/settings/custom_field_definitions");
      return res.json();
    },
    staleTime: 30_000,
  });
  const customFields: Array<{ name: string; label: string; type: string }> = customFieldDefs?.value || [];

  const saveCustomFieldDefs = useMutation({
    mutationFn: async (defs: Array<{ name: string; label: string; type: string }>) => {
      return apiRequest("/api/settings/custom_field_definitions", "PUT", { value: defs });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings/custom_field_definitions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/segments/fields"] });
      toast({ title: "Custom fields updated" });
    },
  });

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteQuery({
    queryKey: ["/api/users-infinite", debouncedSearch],
    queryFn: async ({ pageParam = 0 }) => {
      const params = new URLSearchParams({
        page: String(pageParam),
        limit: String(LIMIT),
        sortBy: "createdAt",
        sortOrder: "desc",
      });
      if (debouncedSearch) params.set("search", debouncedSearch);
      const res = await fetch(`/api/users?${params}`);
      return res.json();
    },
    getNextPageParam: (lastPage, allPages) => {
      const total = lastPage?.pagination?.total || 0;
      const loaded = allPages.reduce((sum: number, p: any) => sum + (p?.data?.length || 0), 0);
      return loaded < total ? allPages.length : undefined;
    },
    initialPageParam: 0,
  });

  // Intersection observer for infinite scroll
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const allUsers: User[] = data?.pages?.flatMap((p: any) => p?.data || []) || [];
  const total = data?.pages?.[0]?.pagination?.total || 0;

  const saveMutation = useMutation({
    mutationFn: async (user: any) => {
      if (user.id) {
        return apiRequest(`/api/users/${user.id}`, "PUT", user);
      } else {
        return apiRequest("/api/users", "POST", user);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users-infinite"] });
      setEditingUser(null);
      setShowAddDialog(false);
      setFormData(emptyUser);
      setCustomFieldValues({});
      toast({ title: editingUser ? "User updated" : "User created" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => apiRequest(`/api/users/${id}`, "DELETE"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users-infinite"] });
      toast({ title: "User deleted" });
    },
  });

  const openEdit = (user: User) => {
    setEditingUser(user);
    setFormData({
      email: user.email || "",
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      phone: user.phone || "",
      userType: user.userType || "cold",
      status: user.status || "active",
      country: user.country || "",
      city: user.city || "",
      language: user.language || "",
      consentEmail: user.consentEmail || false,
      consentSms: user.consentSms || false,
    });
    const cf = user.customFields || {};
    const vals: Record<string, string> = {};
    customFields.forEach(f => { vals[f.name] = cf[f.name] || ""; });
    setCustomFieldValues(vals);
  };

  const openAdd = () => {
    setEditingUser(null);
    setFormData(emptyUser);
    setCustomFieldValues({});
    setShowAddDialog(true);
  };

  const handleSave = () => {
    if (!formData.email) {
      toast({ title: "Email is required", variant: "destructive" });
      return;
    }
    const hasCustom = Object.values(customFieldValues).some(v => v !== "");
    const payload = {
      ...formData,
      ...(hasCustom ? { customFields: customFieldValues } : {}),
    };
    saveMutation.mutate(editingUser ? { id: editingUser.id, ...payload } : payload);
  };

  const addCustomField = () => {
    if (!newFieldName.trim()) return;
    const name = newFieldName.trim().replace(/\s+/g, "_").toLowerCase();
    if (customFields.some(f => f.name === name)) {
      toast({ title: "Field already exists", variant: "destructive" });
      return;
    }
    saveCustomFieldDefs.mutate([...customFields, { name, label: newFieldLabel.trim() || newFieldName.trim(), type: newFieldType }]);
    setNewFieldName("");
    setNewFieldLabel("");
    setNewFieldType("text");
  };

  const removeCustomField = (name: string) => {
    saveCustomFieldDefs.mutate(customFields.filter(f => f.name !== name));
  };

  const typeBadge = (type: string) => {
    const styles: Record<string, string> = {
      loyalty: "bg-indigo-50 text-indigo-700 border-indigo-200",
      newsletter: "bg-green-50 text-green-700 border-green-200",
      cold: "bg-gray-50 text-gray-600 border-gray-200",
    };
    return <Badge variant="outline" className={styles[type] || styles.cold}>{type}</Badge>;
  };

  const statusBadge = (status: string) => {
    const styles: Record<string, string> = {
      active: "bg-emerald-50 text-emerald-700 border-emerald-200",
      unsubscribed: "bg-red-50 text-red-600 border-red-200",
      bounced: "bg-amber-50 text-amber-700 border-amber-200",
    };
    return <Badge variant="outline" className={styles[status] || ""}>{status}</Badge>;
  };

  const dialogOpen = showAddDialog || !!editingUser;
  const closeDialog = () => { setShowAddDialog(false); setEditingUser(null); };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-6">
        <div className="mb-6 flex items-center justify-between">
          <Header title="Customer Data" subtitle={`${total.toLocaleString()} total users`} />
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setShowCustomFieldsDialog(true)}>
              <Settings2 className="h-4 w-4 mr-2" /> Custom Fields
            </Button>
            <Button variant="outline" onClick={() => navigate("/import")}>
              <Upload className="h-4 w-4 mr-2" /> Import Users
            </Button>
            <Button onClick={openAdd} className="bg-[#1E3A5F] hover:bg-[#2A4A70]">
              <Plus className="h-4 w-4 mr-2" /> Add User
            </Button>
          </div>
        </div>

        {/* Search */}
        <div className="mb-4 relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email, name, phone..."
            className="pl-9"
          />
        </div>

        {/* Table */}
        <div className="border rounded-lg overflow-hidden bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 border-b text-left">
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Country</th>
                <th className="px-4 py-3 font-medium">Consent</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                Array.from({ length: 10 }).map((_, i) => (
                  <tr key={i} className="border-b animate-pulse">
                    {Array.from({ length: 8 }).map((_, j) => (
                      <td key={j} className="px-4 py-3"><div className="h-4 bg-gray-200 rounded w-3/4" /></td>
                    ))}
                  </tr>
                ))
              ) : allUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-16 text-center text-muted-foreground">
                    <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
                    <p className="font-medium">No users found</p>
                    <p className="text-xs mt-1">Import users from Excel or add them manually</p>
                  </td>
                </tr>
              ) : (
                allUsers.map((user) => (
                  <tr key={user.id} className="border-b hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-2.5 font-mono text-xs">{user.email}</td>
                    <td className="px-4 py-2.5">
                      {user.firstName || user.lastName
                        ? `${user.firstName || ""} ${user.lastName || ""}`.trim()
                        : <span className="text-muted-foreground">-</span>}
                    </td>
                    <td className="px-4 py-2.5 text-xs">{user.phone || <span className="text-muted-foreground">-</span>}</td>
                    <td className="px-4 py-2.5">{typeBadge(user.userType)}</td>
                    <td className="px-4 py-2.5">{statusBadge(user.status)}</td>
                    <td className="px-4 py-2.5 text-xs">{user.country || "-"}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex gap-1">
                        {user.consentEmail && <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-green-50 text-green-700 border-green-200">Email</Badge>}
                        {user.consentSms && <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-blue-50 text-blue-700 border-blue-200">SMS</Badge>}
                        {!user.consentEmail && !user.consentSms && <span className="text-muted-foreground text-xs">-</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => openEdit(user)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                          onClick={() => {
                            if (confirm(`Delete ${user.email}?`)) {
                              deleteMutation.mutate(user.id);
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Infinite scroll trigger */}
          <div ref={loadMoreRef} className="h-1" />
          {isFetchingNextPage && (
            <div className="flex items-center justify-center py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading more...
            </div>
          )}
          {!isLoading && allUsers.length > 0 && !hasNextPage && (
            <div className="text-center py-3 text-xs text-muted-foreground border-t">
              Showing all {allUsers.length} of {total} users
            </div>
          )}
        </div>
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingUser ? "Edit User" : "Add User"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <div>
              <Label>Email *</Label>
              <Input value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="user@example.com" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>First Name</Label>
                <Input value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} />
              </div>
              <div>
                <Label>Last Name</Label>
                <Input value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} placeholder="+386..." />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>User Type</Label>
                <Select value={formData.userType} onValueChange={(v) => setFormData({ ...formData, userType: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="loyalty">Loyalty</SelectItem>
                    <SelectItem value="newsletter">Newsletter</SelectItem>
                    <SelectItem value="cold">Cold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Status</Label>
                <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="unsubscribed">Unsubscribed</SelectItem>
                    <SelectItem value="bounced">Bounced</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Country</Label>
                <Input value={formData.country} onChange={(e) => setFormData({ ...formData, country: e.target.value })} placeholder="BA" />
              </div>
              <div>
                <Label>City</Label>
                <Input value={formData.city} onChange={(e) => setFormData({ ...formData, city: e.target.value })} />
              </div>
              <div>
                <Label>Language</Label>
                <Input value={formData.language} onChange={(e) => setFormData({ ...formData, language: e.target.value })} placeholder="bs" />
              </div>
            </div>
            <div className="flex gap-6">
              <div className="flex items-center gap-2">
                <Switch checked={formData.consentEmail} onCheckedChange={(v) => setFormData({ ...formData, consentEmail: v })} />
                <Label>Email consent</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={formData.consentSms} onCheckedChange={(v) => setFormData({ ...formData, consentSms: v })} />
                <Label>SMS consent</Label>
              </div>
            </div>
            {customFields.length > 0 && (
              <div className="space-y-3 border-t pt-3">
                <Label className="text-xs font-semibold text-muted-foreground uppercase">Custom Fields</Label>
                <div className="grid grid-cols-2 gap-3">
                  {customFields.map(cf => (
                    <div key={cf.name}>
                      <Label className="text-xs">{cf.label}</Label>
                      <Input
                        type={cf.type === "number" ? "number" : "text"}
                        value={customFieldValues[cf.name] || ""}
                        onChange={(e) => setCustomFieldValues({ ...customFieldValues, [cf.name]: e.target.value })}
                        placeholder={cf.label}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={closeDialog}>Cancel</Button>
              <Button onClick={handleSave} disabled={saveMutation.isPending} className="bg-[#1E3A5F] hover:bg-[#2A4A70]">
                <Save className="h-4 w-4 mr-2" />
                {saveMutation.isPending ? "Saving..." : editingUser ? "Update" : "Create"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Custom Fields Management Dialog */}
      <Dialog open={showCustomFieldsDialog} onOpenChange={setShowCustomFieldsDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Custom Fields</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Custom fields are automatically available in the Rule Engine for segmentation.
          </p>
          <div className="space-y-3 mt-2">
            {customFields.map(cf => (
              <div key={cf.name} className="flex items-center justify-between p-2 bg-muted/50 rounded">
                <div>
                  <span className="font-medium text-sm">{cf.label}</span>
                  <span className="text-xs text-muted-foreground ml-2">({cf.type})</span>
                </div>
                <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-500" onClick={() => removeCustomField(cf.name)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            {customFields.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">No custom fields defined</p>
            )}
            <div className="border-t pt-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Field Name</Label>
                  <Input value={newFieldName} onChange={(e) => setNewFieldName(e.target.value)} placeholder="e.g. loyalty_id" />
                </div>
                <div>
                  <Label className="text-xs">Display Label</Label>
                  <Input value={newFieldLabel} onChange={(e) => setNewFieldLabel(e.target.value)} placeholder="e.g. Loyalty ID" />
                </div>
              </div>
              <div className="flex gap-2">
                <Select value={newFieldType} onValueChange={setNewFieldType}>
                  <SelectTrigger className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text">Text</SelectItem>
                    <SelectItem value="number">Number</SelectItem>
                    <SelectItem value="boolean">Boolean</SelectItem>
                    <SelectItem value="date">Date</SelectItem>
                  </SelectContent>
                </Select>
                <Button onClick={addCustomField} disabled={!newFieldName.trim()} className="flex-1">
                  <Plus className="h-4 w-4 mr-2" /> Add Field
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
