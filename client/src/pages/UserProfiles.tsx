import { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Filter, Download, Users, Phone, Mail, User as UserIcon, MapPin } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

interface FlattenedUser {
  _id: string;
  email: string;
  username: string;
  firstName?: string;
  lastName?: string;
  nickname?: string;
  phone?: string;
  consent_email?: boolean;
  consent_sms?: boolean;
  consent_promocija_email?: boolean;
  consent_promocija_sms?: boolean;
  consent_ponuda_email?: boolean;
  consent_ponuda_sms?: boolean;
  country?: string;
  gender?: string;
  birthday?: string;
  about?: string;
  preferred_language?: string;
  interesta?: string;
  posts_count?: number;
  is_profile_public?: boolean;
  createdAt?: string;
  lastModified?: string;
  lastLogin?: string;
}

interface FilterState {
  hasPhone: boolean | null;
  hasName: boolean | null;
  emailConsent: boolean | null;
  smsConsent: boolean | null;
  country: string;
  gender: string;
  isPublic: boolean | null;
}

export default function UserProfiles() {
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<string>("lastModified");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [displayPage, setDisplayPage] = useState(0);
  const [filters, setFilters] = useState<FilterState>({
    hasPhone: null,
    hasName: null,
    emailConsent: null,
    smsConsent: null,
    country: "all",
    gender: "all",
    isPublic: null
  });

  const observerTarget = useRef(null);
  const ITEMS_PER_PAGE = 20;
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Debounce search term with 500ms delay
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
      setDisplayPage(0); // Reset to first page on search
    }, 500);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Reset page when filters change
  useEffect(() => {
    setDisplayPage(0);
  }, [filters]);

  // Load users from all_users collection
  const {
    data: usersData,
    isLoading,
    refetch
  } = useQuery({
    queryKey: ["/api/users/flattened", debouncedSearchTerm, filters, sortBy, sortOrder, displayPage],
    queryFn: async () => {
      const params = new URLSearchParams({
        limit: ITEMS_PER_PAGE.toString(),
        skip: (displayPage * ITEMS_PER_PAGE).toString(),
        sortBy,
        sortOrder,
      });

      if (debouncedSearchTerm) params.append("search", debouncedSearchTerm);
      if (filters.hasPhone !== null) params.append("hasPhone", filters.hasPhone.toString());
      if (filters.hasName !== null) params.append("hasName", filters.hasName.toString());
      if (filters.emailConsent !== null) params.append("emailConsent", filters.emailConsent.toString());
      if (filters.smsConsent !== null) params.append("smsConsent", filters.smsConsent.toString());
      if (filters.country !== "all") params.append("country", filters.country);
      if (filters.gender !== "all") params.append("gender", filters.gender);
      if (filters.isPublic !== null) params.append("isPublic", filters.isPublic.toString());

      const response = await fetch(`/api/users/flattened?${params.toString()}`);
      return response.json();
    },
    staleTime: 0,
    enabled: true
  });

  // Get dashboard stats for metrics
  const { data: statsData } = useQuery({
    queryKey: ["/api/dashboard/stats"],
    queryFn: async () => {
      const response = await fetch("/api/dashboard/stats");
      return response.json();
    },
    staleTime: 30000
  });

  const users: FlattenedUser[] = usersData?.data || [];
  const pagination = usersData?.pagination || { total: 0, totalPages: 0 };
  const totalUsers = statsData?.data?.totalUsers || 0;

  // Format phone number for display
  const formatPhone = (phone: string) => {
    if (!phone) return "";
    // Basic formatting for display
    return phone.replace(/(\d{3})(\d{3})(\d{4})/, "($1) $2-$3");
  };

  // Export users to CSV
  const exportUsers = async () => {
    try {
      const response = await fetch("/api/users/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ search: debouncedSearchTerm, filters })
      });
      
      if (!response.ok) throw new Error("Export failed");
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `users-export-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      
      toast({ title: "Export completed", description: "Users exported successfully" });
    } catch (error) {
      toast({ title: "Export failed", description: "Failed to export users", variant: "destructive" });
    }
  };

  const clearFilters = () => {
    setFilters({
      hasPhone: null,
      hasName: null,
      emailConsent: null,
      smsConsent: null,
      country: "all",
      gender: "all",
      isPublic: null
    });
    setSearchTerm("");
    setDisplayPage(0);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card className="modern-card border border-gray-200">
            <div className="flex items-center justify-between p-6">
              <div className="text-2xl font-bold text-gray-800">
                {totalUsers.toLocaleString()}
              </div>
              <Users className="h-8 w-8 text-blue-600" />
            </div>
            <div className="text-sm text-gray-600 px-6 pb-6">Total Users</div>
          </Card>

          <Card className="modern-card border border-gray-200">
            <div className="flex items-center justify-between p-6">
              <div className="text-2xl font-bold text-gray-800">
                {Math.round((users.filter(u => u.phone && u.phone.length > 0).length / Math.max(users.length, 1)) * 100)}%
              </div>
              <Phone className="h-8 w-8 text-green-600" />
            </div>
            <div className="text-sm text-gray-600 px-6 pb-6">Have Phone Numbers</div>
          </Card>

          <Card className="modern-card border border-gray-200">
            <div className="flex items-center justify-between p-6">
              <div className="text-2xl font-bold text-gray-800">
                {Math.round((users.filter(u => u.consent_email === true).length / Math.max(users.length, 1)) * 100)}%
              </div>
              <Mail className="h-8 w-8 text-blue-600" />
            </div>
            <div className="text-sm text-gray-600 px-6 pb-6">Email Consent</div>
          </Card>

          <Card className="modern-card border border-gray-200">
            <div className="flex items-center justify-between p-6">
              <div className="text-2xl font-bold text-gray-800">
                {Math.round((users.filter(u => u.consent_sms === true).length / Math.max(users.length, 1)) * 100)}%
              </div>
              <Phone className="h-8 w-8 text-purple-600" />
            </div>
            <div className="text-sm text-gray-600 px-6 pb-6">SMS Consent</div>
          </Card>
        </div>

        {/* Search and Controls */}
        <Card className="modern-card mb-8">
          <div className="p-6">
            <div className="flex flex-col space-y-4 lg:space-y-0 lg:flex-row lg:items-center lg:justify-between">
              
              {/* Search */}
              <div className="flex flex-1 items-center space-x-4 max-w-md">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                  <Input
                    placeholder="Search by name, email, or phone..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                    data-testid="input-search"
                  />
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center space-x-3">
                
                {/* Filters Sheet */}
                <Sheet>
                  <SheetTrigger asChild>
                    <Button variant="outline" data-testid="button-filters">
                      <Filter className="h-4 w-4 mr-2" />
                      Filters
                      {Object.values(filters).some(v => v !== null && v !== "all") && (
                        <Badge variant="secondary" className="ml-2">Active</Badge>
                      )}
                    </Button>
                  </SheetTrigger>
                  <SheetContent>
                    <SheetHeader>
                      <SheetTitle>Filter Users</SheetTitle>
                    </SheetHeader>
                    <div className="space-y-6 mt-6">
                      
                      {/* Phone Filter */}
                      <div>
                        <label className="text-sm font-medium">Has Phone</label>
                        <Select value={filters.hasPhone?.toString() || "all"} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, hasPhone: value === "all" ? null : value === "true" }))
                        }>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Users</SelectItem>
                            <SelectItem value="true">Has Phone</SelectItem>
                            <SelectItem value="false">No Phone</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Name Filter */}
                      <div>
                        <label className="text-sm font-medium">Has Name</label>
                        <Select value={filters.hasName?.toString() || "all"} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, hasName: value === "all" ? null : value === "true" }))
                        }>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Users</SelectItem>
                            <SelectItem value="true">Has Name</SelectItem>
                            <SelectItem value="false">No Name</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Email Consent */}
                      <div>
                        <label className="text-sm font-medium">Email Consent</label>
                        <Select value={filters.emailConsent?.toString() || "all"} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, emailConsent: value === "all" ? null : value === "true" }))
                        }>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Users</SelectItem>
                            <SelectItem value="true">Consented</SelectItem>
                            <SelectItem value="false">Not Consented</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* SMS Consent */}
                      <div>
                        <label className="text-sm font-medium">SMS Consent</label>
                        <Select value={filters.smsConsent?.toString() || "all"} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, smsConsent: value === "all" ? null : value === "true" }))
                        }>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Users</SelectItem>
                            <SelectItem value="true">Consented</SelectItem>
                            <SelectItem value="false">Not Consented</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Country Filter */}
                      <div>
                        <label className="text-sm font-medium">Country</label>
                        <Select value={filters.country} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, country: value }))
                        }>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Countries</SelectItem>
                            <SelectItem value="Slovenia">Slovenia</SelectItem>
                            <SelectItem value="Croatia">Croatia</SelectItem>
                            <SelectItem value="Serbia">Serbia</SelectItem>
                            <SelectItem value="Austria">Austria</SelectItem>
                            <SelectItem value="Germany">Germany</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Gender Filter */}
                      <div>
                        <label className="text-sm font-medium">Gender</label>
                        <Select value={filters.gender} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, gender: value }))
                        }>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Genders</SelectItem>
                            <SelectItem value="male">Male</SelectItem>
                            <SelectItem value="female">Female</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <Separator />
                      
                      <Button onClick={clearFilters} variant="outline" className="w-full">
                        Clear All Filters
                      </Button>
                    </div>
                  </SheetContent>
                </Sheet>

                {/* Sort */}
                <Select value={sortBy} onValueChange={setSortBy}>
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="lastModified">Last Modified</SelectItem>
                    <SelectItem value="createdAt">Created</SelectItem>
                    <SelectItem value="firstName">First Name</SelectItem>
                    <SelectItem value="lastName">Last Name</SelectItem>
                    <SelectItem value="email">Email</SelectItem>
                  </SelectContent>
                </Select>

                <Button variant="outline" onClick={exportUsers} data-testid="button-export">
                  <Download className="h-4 w-4 mr-2" />
                  Export
                </Button>
              </div>
            </div>
          </div>
        </Card>

        {/* Results Info */}
        <div className="flex justify-between items-center mb-6">
          <div className="text-sm text-gray-600">
            Showing {users.length} of {pagination.total.toLocaleString()} users
            {debouncedSearchTerm && ` matching "${debouncedSearchTerm}"`}
          </div>
          <div className="text-sm text-gray-600">
            Page {displayPage + 1} of {pagination.totalPages}
          </div>
        </div>

        {/* Users Table */}
        <Card className="modern-card">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-200">
                <tr>
                  <th className="text-left p-4 font-semibold text-gray-900">User</th>
                  <th className="text-left p-4 font-semibold text-gray-900">Contact</th>
                  <th className="text-left p-4 font-semibold text-gray-900">Consent</th>
                  <th className="text-left p-4 font-semibold text-gray-900">Location</th>
                  <th className="text-left p-4 font-semibold text-gray-900">Profile</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="text-center p-8 text-gray-500">
                      Loading users...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center p-8 text-gray-500">
                      No users found
                    </td>
                  </tr>
                ) : (
                  users.map((user) => (
                    <tr key={user._id} className="border-b border-gray-100 hover:bg-gray-50">
                      
                      {/* User Info */}
                      <td className="p-4">
                        <div className="flex items-center space-x-3">
                          <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
                            <UserIcon className="h-5 w-5 text-blue-600" />
                          </div>
                          <div>
                            <div className="font-semibold text-gray-900">
                              {user.firstName || user.lastName ? 
                                `${user.firstName || ''} ${user.lastName || ''}`.trim() : 
                                user.nickname || 'No Name'}
                            </div>
                            <div className="text-sm text-gray-500">{user.email}</div>
                            {user.username !== user.email && (
                              <div className="text-xs text-gray-400">@{user.username}</div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Contact */}
                      <td className="p-4">
                        <div className="space-y-1">
                          {user.phone ? (
                            <div className="flex items-center space-x-2">
                              <Phone className="h-4 w-4 text-green-600" />
                              <span className="text-sm">{formatPhone(user.phone)}</span>
                            </div>
                          ) : (
                            <div className="flex items-center space-x-2">
                              <Phone className="h-4 w-4 text-gray-300" />
                              <span className="text-sm text-gray-400">No phone</span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Consent */}
                      <td className="p-4">
                        <div className="flex space-x-2">
                          <Badge variant={user.consent_email ? "default" : "secondary"} className="text-xs">
                            {user.consent_email ? "Email ✓" : "Email ✗"}
                          </Badge>
                          <Badge variant={user.consent_sms ? "default" : "secondary"} className="text-xs">
                            {user.consent_sms ? "SMS ✓" : "SMS ✗"}
                          </Badge>
                        </div>
                      </td>

                      {/* Location */}
                      <td className="p-4">
                        {user.country ? (
                          <div className="flex items-center space-x-2">
                            <MapPin className="h-4 w-4 text-gray-500" />
                            <span className="text-sm">{user.country}</span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400">Unknown</span>
                        )}
                      </td>

                      {/* Profile */}
                      <td className="p-4">
                        <div className="space-y-1">
                          <Badge variant={user.is_profile_public ? "default" : "secondary"} className="text-xs">
                            {user.is_profile_public ? "Public" : "Private"}
                          </Badge>
                          {user.posts_count > 0 && (
                            <div className="text-xs text-gray-500">
                              {user.posts_count} posts
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="flex justify-center space-x-2 mt-8">
            <Button
              variant="outline"
              disabled={displayPage === 0}
              onClick={() => setDisplayPage(prev => Math.max(0, prev - 1))}
              data-testid="button-prev-page"
            >
              Previous
            </Button>
            
            <div className="flex items-center space-x-1">
              {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
                const pageNum = Math.max(0, Math.min(pagination.totalPages - 5, displayPage - 2)) + i;
                return (
                  <Button
                    key={pageNum}
                    variant={pageNum === displayPage ? "default" : "outline"}
                    size="sm"
                    onClick={() => setDisplayPage(pageNum)}
                    data-testid={`button-page-${pageNum}`}
                  >
                    {pageNum + 1}
                  </Button>
                );
              })}
            </div>

            <Button
              variant="outline"
              disabled={displayPage >= pagination.totalPages - 1}
              onClick={() => setDisplayPage(prev => Math.min(pagination.totalPages - 1, prev + 1))}
              data-testid="button-next-page"
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}