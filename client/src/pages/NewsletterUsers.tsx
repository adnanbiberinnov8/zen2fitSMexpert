import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertNewsletterUserSchema } from "@shared/schema";
import { z } from "zod";
import { Plus, Search, Edit, Trash2, Mail, Users, TrendingUp } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type NewsletterUser = {
  _id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  source: string;
  status: 'active' | 'unsubscribed' | 'bounced';
  tags: string[];
  subscriptionDate: string;
  unsubscribeDate?: string;
  doubleOptIn: boolean;
  createdAt: string;
};

type NewsletterUserFormData = z.infer<typeof insertNewsletterUserSchema>;

export default function NewsletterUsers() {
  const [page, setPage] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<NewsletterUser | null>(null);
  
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch newsletter users
  const { data: usersData, isLoading } = useQuery({
    queryKey: ['/api/newsletter-users', page, searchTerm, statusFilter],
    queryFn: () => apiRequest(`/api/newsletter-users?page=${page}&limit=20&search=${searchTerm}&status=${statusFilter}`)
  });

  // Fetch stats
  const { data: statsData } = useQuery({
    queryKey: ['/api/newsletter-users/stats/overview'],
    queryFn: () => apiRequest('/api/newsletter-users/stats/overview')
  });

  const form = useForm<NewsletterUserFormData>({
    resolver: zodResolver(insertNewsletterUserSchema),
    defaultValues: {
      email: "",
      firstName: "",
      lastName: "",
      phone: "",
      source: "manual",
      status: "active",
      tags: [],
      doubleOptIn: false
    }
  });

  // Create newsletter user mutation
  const createMutation = useMutation({
    mutationFn: (data: NewsletterUserFormData) => 
      apiRequest('/api/newsletter-users', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/newsletter-users'] });
      queryClient.invalidateQueries({ queryKey: ['/api/newsletter-users/stats/overview'] });
      setIsCreateDialogOpen(false);
      form.reset();
      toast({ title: "Newsletter user created successfully" });
    },
    onError: (error: any) => {
      toast({ 
        title: "Error creating newsletter user", 
        description: error.message || "Something went wrong",
        variant: "destructive" 
      });
    }
  });

  // Update newsletter user mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<NewsletterUserFormData> }) => 
      apiRequest(`/api/newsletter-users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/newsletter-users'] });
      setEditingUser(null);
      form.reset();
      toast({ title: "Newsletter user updated successfully" });
    },
    onError: (error: any) => {
      toast({ 
        title: "Error updating newsletter user", 
        description: error.message || "Something went wrong",
        variant: "destructive" 
      });
    }
  });

  // Delete newsletter user mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => 
      apiRequest(`/api/newsletter-users/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/newsletter-users'] });
      queryClient.invalidateQueries({ queryKey: ['/api/newsletter-users/stats/overview'] });
      toast({ title: "Newsletter user deleted successfully" });
    },
    onError: (error: any) => {
      toast({ 
        title: "Error deleting newsletter user", 
        description: error.message || "Something went wrong",
        variant: "destructive" 
      });
    }
  });

  const handleSubmit = (data: NewsletterUserFormData) => {
    if (editingUser) {
      updateMutation.mutate({ id: editingUser._id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleEdit = (user: NewsletterUser) => {
    setEditingUser(user);
    form.reset({
      email: user.email,
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      phone: user.phone || "",
      source: user.source,
      status: user.status,
      tags: user.tags,
      doubleOptIn: user.doubleOptIn
    });
    setIsCreateDialogOpen(true);
  };

  const handleDelete = (user: NewsletterUser) => {
    if (confirm(`Are you sure you want to delete ${user.email}?`)) {
      deleteMutation.mutate(user._id);
    }
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case 'active': return 'default';
      case 'unsubscribed': return 'secondary';
      case 'bounced': return 'destructive';
      default: return 'outline';
    }
  };

  const stats = statsData?.data || {};
  const users = usersData?.data || [];
  const pagination = usersData?.pagination || { page: 0, totalPages: 0, total: 0 };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold" data-testid="page-title">Newsletter Users</h1>
          <p className="text-muted-foreground">Manage your newsletter subscribers separately from main user database</p>
        </div>
        <Dialog open={isCreateDialogOpen} onOpenChange={(open) => {
          setIsCreateDialogOpen(open);
          if (!open) {
            setEditingUser(null);
            form.reset();
          }
        }}>
          <DialogTrigger asChild>
            <Button data-testid="button-create">
              <Plus className="h-4 w-4 mr-2" />
              Add Newsletter User
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle data-testid="dialog-title">
                {editingUser ? 'Edit Newsletter User' : 'Add Newsletter User'}
              </DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input {...field} type="email" data-testid="input-email" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="firstName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>First Name</FormLabel>
                        <FormControl>
                          <Input {...field} data-testid="input-firstName" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="lastName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Last Name</FormLabel>
                        <FormControl>
                          <Input {...field} data-testid="input-lastName" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Phone</FormLabel>
                      <FormControl>
                        <Input {...field} data-testid="input-phone" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="source"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Source</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl>
                            <SelectTrigger data-testid="select-source">
                              <SelectValue placeholder="Select source" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="manual">Manual</SelectItem>
                            <SelectItem value="import">Import</SelectItem>
                            <SelectItem value="api">API</SelectItem>
                            <SelectItem value="website">Website</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="status"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Status</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl>
                            <SelectTrigger data-testid="select-status">
                              <SelectValue placeholder="Select status" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="unsubscribed">Unsubscribed</SelectItem>
                            <SelectItem value="bounced">Bounced</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <div className="flex justify-end space-x-2">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setIsCreateDialogOpen(false)}
                    data-testid="button-cancel"
                  >
                    Cancel
                  </Button>
                  <Button 
                    type="submit" 
                    disabled={createMutation.isPending || updateMutation.isPending}
                    data-testid="button-save"
                  >
                    {editingUser ? 'Update' : 'Create'}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Subscribers</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="stat-total">{stats.total || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active</CardTitle>
            <Mail className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600" data-testid="stat-active">{stats.active || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Unsubscribed</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600" data-testid="stat-unsubscribed">{stats.unsubscribed || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Recent Signups</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="stat-recent">{stats.recentSignups || 0}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
          <Input
            placeholder="Search newsletter users..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
            data-testid="input-search"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-48" data-testid="select-filter">
            <SelectValue placeholder="Filter by status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="unsubscribed">Unsubscribed</SelectItem>
            <SelectItem value="bounced">Bounced</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Users List */}
      <Card>
        <CardHeader>
          <CardTitle>Newsletter Subscribers</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8" data-testid="loading">Loading...</div>
          ) : users.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground" data-testid="empty-state">
              No newsletter users found
            </div>
          ) : (
            <div className="space-y-4">
              {users.map((user: NewsletterUser) => (
                <div 
                  key={user._id} 
                  className="flex items-center justify-between p-4 border rounded-lg"
                  data-testid={`user-row-${user._id}`}
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium" data-testid={`user-email-${user._id}`}>
                        {user.email}
                      </span>
                      <Badge variant={getStatusBadgeVariant(user.status)} data-testid={`user-status-${user._id}`}>
                        {user.status}
                      </Badge>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {user.firstName || user.lastName ? 
                        `${user.firstName || ''} ${user.lastName || ''}`.trim() : 
                        'No name provided'
                      }
                      {user.source && ` • Source: ${user.source}`}
                      {user.tags.length > 0 && ` • Tags: ${user.tags.join(', ')}`}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Subscribed: {new Date(user.subscriptionDate).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button 
                      size="sm" 
                      variant="outline" 
                      onClick={() => handleEdit(user)}
                      data-testid={`button-edit-${user._id}`}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button 
                      size="sm" 
                      variant="outline" 
                      onClick={() => handleDelete(user)}
                      data-testid={`button-delete-${user._id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          
          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex justify-between items-center mt-6">
              <div className="text-sm text-muted-foreground">
                Page {pagination.page + 1} of {pagination.totalPages} ({pagination.total} total)
              </div>
              <div className="flex gap-2">
                <Button 
                  size="sm" 
                  variant="outline" 
                  disabled={pagination.page === 0}
                  onClick={() => setPage(pagination.page - 1)}
                  data-testid="button-previous"
                >
                  Previous
                </Button>
                <Button 
                  size="sm" 
                  variant="outline" 
                  disabled={pagination.page >= pagination.totalPages - 1}
                  onClick={() => setPage(pagination.page + 1)}
                  data-testid="button-next"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}