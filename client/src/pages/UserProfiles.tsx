import { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Search, Filter, Download, Users, Phone, Mail, User as UserIcon, MapPin, Eye, Calendar, Shield, Activity, Database, RefreshCw, CheckCircle, XCircle, MailOpen, MousePointerClick, AlertTriangle, TrendingUp, ShoppingCart } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { apiRequest } from "@/lib/queryClient";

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
  _source?: 'loyalty' | 'newsletter' | 'unknown';
  userType?: string;
}

interface FilterState {
  hasPhone: boolean | null;
  hasName: boolean | null;
  emailConsent: boolean | null;
  smsConsent: boolean | null;
  country: string;
  gender: string;
  isPublic: boolean | null;
  source: 'all' | 'loyalty' | 'newsletter';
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
    isPublic: null,
    source: "all"
  });

  const observerTarget = useRef(null);
  const ITEMS_PER_PAGE = 20;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isGenerating, setIsGenerating] = useState(false);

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

  // Load users from unified collection (SF users + newsletter users)
  const {
    data: usersData,
    isLoading,
    refetch
  } = useQuery({
    queryKey: ["/api/users", debouncedSearchTerm, filters, sortBy, sortOrder, displayPage],
    queryFn: async () => {
      const params = new URLSearchParams({
        limit: ITEMS_PER_PAGE.toString(),
        page: displayPage.toString(),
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
      if (filters.source !== "all") params.append("source", filters.source);

      const response = await fetch(`/api/users?${params.toString()}`);
      return response.json();
    },
    staleTime: 0,
    enabled: !!debouncedSearchTerm || Object.values(filters).some(v => v !== null && v !== "all") // Only fetch when searching or filtering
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

  // Job status state
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState<any>(null);

  // Poll for job status
  const { data: jobStatusData } = useQuery({
    queryKey: ["/api/aggregation/job-status"],
    enabled: isGenerating || currentJobId !== null,
    refetchInterval: isGenerating ? 2000 : false, // Poll every 2 seconds when generating
  });

  // Update job progress when data changes
  useEffect(() => {
    if (jobStatusData && typeof jobStatusData === 'object' && 'data' in jobStatusData && jobStatusData.data) {
      setJobProgress(jobStatusData.data);
      
      if ((jobStatusData.data as any).status === 'completed') {
        setIsGenerating(false);
        setCurrentJobId(null);
        toast({
          title: "Success",
          description: (jobStatusData.data as any).message || "Unified collection generated successfully",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/users"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      } else if ((jobStatusData.data as any).status === 'failed') {
        setIsGenerating(false);
        setCurrentJobId(null);
        toast({
          title: "Error",
          description: (jobStatusData.data as any).error || "Failed to generate unified collection",
          variant: "destructive",
        });
      }
    } else if (!isGenerating) {
      setJobProgress(null);
    }
  }, [jobStatusData, isGenerating, queryClient, toast]);

  // Unified collection generation mutation (updated to use memory-efficient enhanced endpoint)
  const generateUnifiedMutation = useMutation({
    mutationFn: () => apiRequest("/api/aggregation/create-enhanced", "POST", {}, {
      'X-API-Key': 'default_key' // Required for enhanced endpoint
    }),
    onMutate: () => {
      setIsGenerating(true);
      setJobProgress(null);
    },
    onSuccess: (data: any) => {
      if (data.data?.jobId) {
        setCurrentJobId(data.data.jobId);
      }
      toast({
        title: "Job Started",
        description: data.message || "Unified collection generation started",
      });
    },
    onError: (error: any) => {
      console.error("Error starting unified collection job:", error);
      toast({
        title: "Error",
        description: error.details || "Failed to start unified collection job",
        variant: "destructive",
      });
      setIsGenerating(false);
      setCurrentJobId(null);
    },
  });
  
  // For stats calculations, use all users count from statsData (not filtered results)
  const loyaltyUsers = statsData?.data?.loyaltyUsers || statsData?.data?.sfUsers || 0;
  const newsletterUsers = statsData?.data?.newsletterUsers || 0;
  const allUsersStats = {
    total: loyaltyUsers + newsletterUsers,
    loyaltyUsers: loyaltyUsers,
    newsletterUsers: newsletterUsers,
    hasPhone: Math.round((statsData?.data?.usersWithPhone || 0) / Math.max(loyaltyUsers + newsletterUsers, 1) * 100),
    emailConsent: Math.round((statsData?.data?.emailConsentCount || 0) / Math.max(loyaltyUsers + newsletterUsers, 1) * 100),
    smsConsent: Math.round((statsData?.data?.smsConsentCount || 0) / Math.max(loyaltyUsers + newsletterUsers, 1) * 100)
  };
  
  // Calculate progress bar percentage for loyalty vs newsletter
  const loyaltyPercentage = allUsersStats.total > 0 ? Math.round((allUsersStats.loyaltyUsers / allUsersStats.total) * 100) : 0;

  // Format phone number for display
  const formatPhone = (phone: string | null | undefined) => {
    if (!phone || typeof phone !== 'string') return "";
    return phone.replace(/(\d{3})(\d{3})(\d{4})/, "($1) $2-$3");
  };

  // Get user initials for avatar
  const getUserInitials = (user: FlattenedUser) => {
    if (user.firstName && user.lastName) {
      return `${user.firstName[0]}${user.lastName[0]}`.toUpperCase();
    }
    if (user.firstName) return user.firstName[0].toUpperCase();
    if (user.lastName) return user.lastName[0].toUpperCase();
    if (user.nickname) return user.nickname[0].toUpperCase();
    return user.email[0].toUpperCase();
  };

  // Get user display name
  const getUserDisplayName = (user: FlattenedUser) => {
    if (user.firstName || user.lastName) {
      return `${user.firstName || ''} ${user.lastName || ''}`.trim();
    }
    return user.nickname || user.email.split('@')[0];
  };

  // Get user source info for badge
  const getUserSource = (user: FlattenedUser): { label: string; variant: 'default' | 'secondary' | 'outline' } => {
    const source = user._source || user.userType;
    if (source === 'loyalty' || source === 'sf') {
      return { label: 'Loyalty', variant: 'default' };
    }
    if (source === 'newsletter') {
      return { label: 'Newsletter', variant: 'secondary' };
    }
    return { label: 'Unknown', variant: 'outline' };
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
      isPublic: null,
      source: "all"
    });
    setSearchTerm("");
    setDisplayPage(0);
  };

  const hasActiveSearch = debouncedSearchTerm || Object.values(filters).some(v => v !== null && v !== "all");

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      <Header title="Customer Data" description="Unified customer data from SF users and newsletter subscribers" />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Hero Section with Stats */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Customer Data</h1>
          <p className="text-gray-600 mb-8">Unified customer data from SF users and newsletter subscribers</p>
          
          {/* Stats Grid - Redesigned */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Total Users Card with Loyalty/Newsletter Breakdown */}
            <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg hover:shadow-xl transition-all duration-300 md:col-span-2" data-testid="card-user-breakdown">
              <CardContent className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="text-4xl font-bold text-gray-900">
                      {allUsersStats.total >= 1000 
                        ? `${(allUsersStats.total / 1000).toFixed(allUsersStats.total >= 100000 ? 0 : 1)}K`
                        : allUsersStats.total.toLocaleString()}
                    </div>
                    <div className="text-sm text-gray-600 mt-1">Total Users</div>
                  </div>
                  <div className="p-3 bg-purple-100 rounded-full">
                    <Users className="h-6 w-6 text-purple-600" />
                  </div>
                </div>
                
                {/* Loyalty and Newsletter Badges */}
                <div className="flex items-center gap-3 mb-3">
                  <Badge className="bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1 text-sm font-medium" data-testid="badge-loyalty-count">
                    {allUsersStats.loyaltyUsers >= 1000 
                      ? `${(allUsersStats.loyaltyUsers / 1000).toFixed(1)}K`
                      : allUsersStats.loyaltyUsers.toLocaleString()} Loyalty
                  </Badge>
                  <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-1 text-sm font-medium" data-testid="badge-newsletter-count">
                    {allUsersStats.newsletterUsers >= 1000 
                      ? `${(allUsersStats.newsletterUsers / 1000).toFixed(1)}K`
                      : allUsersStats.newsletterUsers.toLocaleString()} Newsletter
                  </Badge>
                </div>
                
                {/* Progress Bar */}
                <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-indigo-500 to-indigo-400 transition-all duration-500"
                    style={{ width: `${loyaltyPercentage}%` }}
                    data-testid="progress-loyalty"
                  />
                </div>
              </CardContent>
            </Card>

            {/* With Phone Card */}
            <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg hover:shadow-xl transition-all duration-300">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-bold text-gray-900">
                      {allUsersStats.hasPhone}%
                    </div>
                    <div className="text-sm text-gray-600">With Phone</div>
                  </div>
                  <div className="p-3 bg-green-100 rounded-full">
                    <Phone className="h-6 w-6 text-green-600" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg hover:shadow-xl transition-all duration-300">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-bold text-gray-900">
                      {allUsersStats.emailConsent}%
                    </div>
                    <div className="text-sm text-gray-600">Email Consent</div>
                  </div>
                  <div className="p-3 bg-emerald-100 rounded-full">
                    <Shield className="h-6 w-6 text-emerald-600" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg hover:shadow-xl transition-all duration-300">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-bold text-gray-900">
                      {allUsersStats.smsConsent}%
                    </div>
                    <div className="text-sm text-gray-600">SMS Consent</div>
                  </div>
                  <div className="p-3 bg-purple-100 rounded-full">
                    <Phone className="h-6 w-6 text-purple-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Search Section */}
        <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg mb-8">
          <CardContent className="p-8">
            <div className="flex flex-col space-y-6 lg:space-y-0 lg:flex-row lg:items-center lg:justify-between">
              
              {/* Search Bar */}
              <div className="flex-1 max-w-xl">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400 h-5 w-5" />
                  <Input
                    placeholder="Search users by name, email, or phone..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-12 h-12 text-lg border-2 border-gray-200 focus:border-blue-500 transition-colors"
                    data-testid="input-search"
                  />
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center space-x-4">
                
                {/* Filters */}
                <Sheet>
                  <SheetTrigger asChild>
                    <Button variant="outline" className="h-12 px-6" data-testid="button-filters">
                      <Filter className="h-4 w-4 mr-2" />
                      Filters
                      {Object.values(filters).some(v => v !== null && v !== "all") && (
                        <Badge variant="secondary" className="ml-2">Active</Badge>
                      )}
                    </Button>
                  </SheetTrigger>
                  <SheetContent className="w-80">
                    <SheetHeader>
                      <SheetTitle>Filter Users</SheetTitle>
                    </SheetHeader>
                    <div className="space-y-6 mt-6">
                      
                      {/* Phone Filter */}
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">Phone Number</label>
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
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">Full Name</label>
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
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">Email Marketing</label>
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
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">SMS Marketing</label>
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

                      {/* User Source Filter */}
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">User Source</label>
                        <Select value={filters.source} onValueChange={(value: 'all' | 'loyalty' | 'newsletter') => 
                          setFilters(prev => ({ ...prev, source: value }))
                        }>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Users</SelectItem>
                            <SelectItem value="loyalty">Loyalty Users (SF)</SelectItem>
                            <SelectItem value="newsletter">Newsletter Users</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Country Filter */}
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">Country</label>
                        <Select value={filters.country} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, country: value }))
                        }>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Countries</SelectItem>
                            <SelectItem value="sl">Slovenia (sl)</SelectItem>
                            <SelectItem value="hr">Croatia (hr)</SelectItem>
                            <SelectItem value="sr">Serbia (sr)</SelectItem>
                            <SelectItem value="ro">Romania (ro)</SelectItem>
                            <SelectItem value="at">Austria (at)</SelectItem>
                            <SelectItem value="de">Germany (de)</SelectItem>
                            <SelectItem value="ba">Bosnia and Herzegovina (ba)</SelectItem>
                            <SelectItem value="me">Montenegro (me)</SelectItem>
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
                  <SelectTrigger className="w-40 h-12">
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

                <div className="flex flex-col gap-2">
                  <Button 
                    variant="outline" 
                    onClick={() => generateUnifiedMutation.mutate()} 
                    disabled={isGenerating}
                    className="h-12 px-6" 
                    data-testid="button-generate-unified"
                  >
                    {isGenerating ? (
                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Database className="h-4 w-4 mr-2" />
                    )}
                    {isGenerating ? "Generating..." : "Generate Unified"}
                  </Button>
                  
                  {/* Job Progress Display */}
                  {jobProgress && isGenerating && (
                    <div className="w-48">
                      <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
                        <span className="truncate">{jobProgress.message}</span>
                        <span className="font-medium">{jobProgress.progress || 0}%</span>
                      </div>
                      <Progress 
                        value={jobProgress.progress || 0} 
                        className="h-1" 
                        data-testid="progress-unified-generation"
                      />
                    </div>
                  )}
                </div>

                <Button variant="outline" onClick={exportUsers} className="h-12 px-6" data-testid="button-export">
                  <Download className="h-4 w-4 mr-2" />
                  Export
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Results Section */}
        {hasActiveSearch && (
          <>
            {/* Results Info */}
            <div className="flex justify-between items-center mb-6">
              <div className="text-sm text-gray-600">
                {isLoading ? "Searching..." : `Found ${pagination.total.toLocaleString()} users`}
                {debouncedSearchTerm && ` matching "${debouncedSearchTerm}"`}
              </div>
              {pagination.totalPages > 1 && (
                <div className="text-sm text-gray-600">
                  Page {displayPage + 1} of {pagination.totalPages}
                </div>
              )}
            </div>

            {/* Users Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <Card key={i} className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
                    <CardContent className="p-6">
                      <div className="animate-pulse">
                        <div className="flex items-center space-x-4 mb-4">
                          <div className="w-12 h-12 bg-gray-200 rounded-full"></div>
                          <div className="space-y-2">
                            <div className="h-4 bg-gray-200 rounded w-32"></div>
                            <div className="h-3 bg-gray-200 rounded w-24"></div>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="h-3 bg-gray-200 rounded w-full"></div>
                          <div className="h-3 bg-gray-200 rounded w-2/3"></div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))
              ) : users.length === 0 ? (
                <div className="col-span-full text-center py-16">
                  <div className="text-gray-400 mb-4">
                    <Search className="h-16 w-16 mx-auto" />
                  </div>
                  <h3 className="text-lg font-medium text-gray-900 mb-2">No users found</h3>
                  <p className="text-gray-500">Try adjusting your search or filters</p>
                </div>
              ) : (
                users.map((user) => (
                  <UserDetailDialog key={user._id} user={user}>
                    <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg hover:shadow-xl transition-all duration-300 cursor-pointer hover:scale-105">
                      <CardContent className="p-6">
                        
                        {/* User Header */}
                        <div className="flex items-center space-x-4 mb-4">
                          <Avatar className="h-12 w-12">
                            <AvatarFallback className="bg-blue-100 text-blue-600 font-semibold">
                              {getUserInitials(user)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-gray-900 truncate">
                              {getUserDisplayName(user)}
                            </div>
                            <div className="text-sm text-gray-500 truncate">{user.email}</div>
                          </div>
                        </div>

                        {/* Contact Info */}
                        <div className="space-y-2 mb-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                              <Phone className="h-4 w-4 text-gray-400" />
                              <span className="text-sm text-gray-600">
                                {user.phone ? formatPhone(user.phone) : "No phone"}
                              </span>
                            </div>
                          </div>
                          
                          {user.country && (
                            <div className="flex items-center space-x-2">
                              <MapPin className="h-4 w-4 text-gray-400" />
                              <span className="text-sm text-gray-600">{user.country}</span>
                            </div>
                          )}
                        </div>

                        {/* Source and Consent Badges */}
                        <div className="flex flex-wrap gap-2 mb-4">
                          {/* User Source Badge */}
                          <Badge 
                            variant={getUserSource(user).variant} 
                            className={`text-xs ${getUserSource(user).label === 'Loyalty' ? 'bg-indigo-100 text-indigo-700' : 'bg-green-100 text-green-700'}`}
                            data-testid={`badge-source-${user._id}`}
                          >
                            {getUserSource(user).label === 'Loyalty' ? (
                              <UserIcon className="h-3 w-3 mr-1" />
                            ) : (
                              <Mail className="h-3 w-3 mr-1" />
                            )}
                            {getUserSource(user).label}
                          </Badge>
                          <Badge variant={user.consent_email ? "default" : "secondary"} className="text-xs">
                            <Mail className="h-3 w-3 mr-1" />
                            Email
                          </Badge>
                          <Badge variant={user.consent_sms ? "default" : "secondary"} className="text-xs">
                            <Phone className="h-3 w-3 mr-1" />
                            SMS
                          </Badge>
                          <Badge variant={user.is_profile_public ? "default" : "secondary"} className="text-xs">
                            <Eye className="h-3 w-3 mr-1" />
                            {user.is_profile_public ? "Public" : "Private"}
                          </Badge>
                        </div>

                        {/* Footer */}
                        <div className="flex items-center justify-between text-xs text-gray-500">
                          <span>Click to view details</span>
                          <div className="flex items-center space-x-1">
                            <Activity className="h-3 w-3" />
                            <span>{user.posts_count || 0} posts</span>
                          </div>
                        </div>
                        
                      </CardContent>
                    </Card>
                  </UserDetailDialog>
                ))
              )}
            </div>

            {/* Pagination */}
            {pagination.totalPages > 1 && users.length > 0 && (
              <div className="flex justify-center space-x-2 mt-12">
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
          </>
        )}

        {/* Empty State */}
        {!hasActiveSearch && (
          <div className="text-center py-16">
            <div className="text-gray-400 mb-6">
              <Search className="h-24 w-24 mx-auto" />
            </div>
            <h3 className="text-2xl font-semibold text-gray-900 mb-4">Search Your Users</h3>
            <p className="text-gray-600 mb-8 max-w-md mx-auto">
              Use the search bar above to find users by name, email, or phone number. 
              You can also apply filters to narrow down your results.
            </p>
            <div className="flex flex-wrap justify-center gap-4 text-sm text-gray-500">
              <div className="flex items-center space-x-2">
                <Search className="h-4 w-4" />
                <span>Search by name, email, phone</span>
              </div>
              <div className="flex items-center space-x-2">
                <Filter className="h-4 w-4" />
                <span>Filter by consent, location</span>
              </div>
              <div className="flex items-center space-x-2">
                <Eye className="h-4 w-4" />
                <span>Click users for details</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// User Detail Dialog Component
interface UserDetailDialogProps {
  user: FlattenedUser;
  children: React.ReactNode;
}

function UserDetailDialog({ user, children }: UserDetailDialogProps) {
  const [userDetails, setUserDetails] = useState<any>(null);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [emailInteractions, setEmailInteractions] = useState<any>(null);
  const [pixelOrders, setPixelOrders] = useState<{ orders: any[]; stats: any } | null>(null);
  const [loading, setLoading] = useState(false);

  const loadUserDetails = async () => {
    setLoading(true);
    try {
      // Load full user details including purchases, events, email interactions, and pixel orders
      const [userResponse, purchasesResponse, eventsResponse, emailInteractionsResponse, pixelOrdersResponse] = await Promise.all([
        fetch(`/api/users/${user._id}`),
        fetch(`/api/users/${user._id}/purchases`),
        fetch(`/api/users/${user._id}/events`),
        fetch(`/api/users/${user._id}/email-interactions`),
        fetch(`/api/pixel/orders/by-user/${user._id}`)
      ]);

      const userData = await userResponse.json();
      const purchasesData = await purchasesResponse.json();
      const eventsData = await eventsResponse.json();
      const emailInteractionsData = await emailInteractionsResponse.json();
      const pixelOrdersData = await pixelOrdersResponse.json();

      setUserDetails(userData.data || user);
      setPurchases(purchasesData.data || []);
      setEvents(eventsData.data || []);
      setEmailInteractions(emailInteractionsData.data || null);
      setPixelOrders(pixelOrdersData || null);
    } catch (error) {
      console.error("Error loading user details:", error);
      setUserDetails(user);
      setPurchases([]);
      setEvents([]);
      setEmailInteractions(null);
      setPixelOrders(null);
    }
    setLoading(false);
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return "Never";
    return new Date(dateString).toLocaleDateString();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'EUR'
    }).format(amount);
  };

  const getUserInitials = (user: FlattenedUser) => {
    if (user.firstName && user.lastName) {
      return `${user.firstName[0]}${user.lastName[0]}`.toUpperCase();
    }
    if (user.firstName) return user.firstName[0].toUpperCase();
    if (user.lastName) return user.lastName[0].toUpperCase();
    if (user.nickname) return user.nickname[0].toUpperCase();
    return user.email[0].toUpperCase();
  };

  const getUserDisplayName = (user: FlattenedUser) => {
    if (user.firstName || user.lastName) {
      return `${user.firstName || ''} ${user.lastName || ''}`.trim();
    }
    return user.nickname || user.email.split('@')[0];
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <div onClick={loadUserDetails}>
          {children}
        </div>
      </DialogTrigger>
      <DialogContent className="max-w-4xl max-h-[90vh]">
        <DialogHeader>
          <div className="flex items-start space-x-4">
            <Avatar className="h-16 w-16">
              <AvatarFallback className="bg-blue-100 text-blue-600 font-semibold text-lg">
                {getUserInitials(user)}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <DialogTitle className="text-2xl font-semibold">
                  {getUserDisplayName(user)}
                </DialogTitle>
                {/* User Source Badge */}
                <Badge 
                  className={`text-xs ${
                    (user._source === 'loyalty' || user.userType === 'loyalty')
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-green-100 text-green-700'
                  }`}
                  data-testid="badge-user-source"
                >
                  {(user._source === 'loyalty' || user.userType === 'loyalty')
                    ? 'Loyalty User'
                    : 'Newsletter User'}
                </Badge>
              </div>
              <p className="text-sm text-gray-600">{user.email}</p>
              <p className="text-xs text-gray-500 mt-1">Complete user profile information, consents, and activity history</p>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="max-h-[70vh]">
          {loading ? (
            <div className="text-center p-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
              Loading user details...
            </div>
          ) : (
            <div className="space-y-6 p-1">
              
              {/* Profile Information */}
              <div className="border rounded-lg p-6">
                <h3 className="text-lg font-semibold mb-4 flex items-center">
                  <UserIcon className="h-5 w-5 mr-2" />
                  Profile Information
                </h3>
                <div className="grid grid-cols-2 gap-x-8 gap-y-4">
                  <div>
                    <p className="text-sm text-gray-600">First Name</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.profile?.firstName || user.firstName || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Last Name</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.profile?.lastName || user.lastName || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Email</p>
                    <p className="text-sm font-medium break-all">{user.email || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Username</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.rawSFData?.sfUser?.user_name || user.username || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Phone</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.contact?.phone || user.phone || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Country</p>
                    <p className="text-sm font-medium">{((userDetails as any)?.rawSFData?.sitefinityProfile?.profileData?.country || (userDetails as any)?.address?.country || user.country)?.toUpperCase() || 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Gender</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.profile?.gender || user.gender || 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Birthday</p>
                    <p className="text-sm font-medium">
                      {(userDetails as any)?.profile?.dateOfBirth 
                        ? formatDate((userDetails as any).profile.dateOfBirth)
                        : user.birthday 
                          ? formatDate(user.birthday) 
                          : 'Not provided'
                      }
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Posts</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.rawSFData?.sitefinityProfile?.profileData?.posts_count || user.posts_count || 0}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Profile</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.rawSFData?.sitefinityProfile?.profileData?.is_profile_public || user.is_profile_public ? 'Public' : 'Private'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Language</p>
                    <p className="text-sm font-medium">{((userDetails as any)?.profile?.preferredLanguage || user.preferred_language)?.toUpperCase() || 'Not set'}</p>
                  </div>
                </div>
              </div>

              {/* Interests & Preferences */}
              <div className="border rounded-lg p-6">
                <h3 className="text-lg font-semibold mb-4 flex items-center">
                  <UserIcon className="h-5 w-5 mr-2" />
                  Interests & Preferences
                </h3>
                <div>
                  <p className="text-sm text-gray-600 mb-2">User Interests</p>
                  <div className="flex flex-wrap gap-2">
                    {(() => {
                      const interests = (userDetails as any)?.preferences?.interests || (user as any)?.preferences?.interests;
                      const interestList = typeof interests === 'string' 
                        ? interests.split(',').map((i: string) => i.trim())
                        : Array.isArray(interests) ? interests : [];
                      
                      return interestList.length > 0 ? (
                        interestList.map((interest: string, index: number) => (
                          <Badge key={index} variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-xs">
                            {interest === 'ttWomanInterest' || interest === 'WomanInterest' ? "Women's Interest" :
                             interest === 'ttManInterest' || interest === 'ManInterest' ? "Men's Interest" :
                             interest}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-sm text-gray-500">No interests specified</span>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Account Details */}
              <div className="border rounded-lg p-6">
                <h3 className="text-lg font-semibold mb-4 flex items-center">
                  <Database className="h-5 w-5 mr-2" />
                  Account Details
                </h3>
                <div className="grid grid-cols-2 gap-x-8 gap-y-4">
                  <div>
                    <p className="text-sm text-gray-600">User Type</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.userType || (user as any).userType || 'loyalty'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Source</p>
                    <p className="text-sm font-medium">{(userDetails as any)?.source || (user as any).source || 'SF'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Account Created</p>
                    <p className="text-sm font-medium">
                      {(userDetails as any)?.rawSFData?.sfUser?.creation_date 
                        ? formatDate((userDetails as any).rawSFData.sfUser.creation_date)
                        : (userDetails as any)?.createdAt
                          ? formatDate((userDetails as any).createdAt)
                          : 'Unknown'
                      }
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Account Status</p>
                    <p className="text-sm font-medium">{((userDetails as any)?.security?.accountStatus || (userDetails as any)?.rawSFData?.sfUser?.is_approved) ? 'Active' : 'Pending'}</p>
                  </div>
                </div>
              </div>

              {/* Email Engagement */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <MailOpen className="h-5 w-5" />
                    <span>Email Engagement</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {emailInteractions ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-4 gap-4">
                        <div className="text-center p-4 bg-blue-50 rounded-lg" data-testid="email-opens-stat">
                          <MailOpen className="h-6 w-6 text-blue-500 mx-auto mb-2" />
                          <div className="text-2xl font-bold text-blue-700">{emailInteractions.stats?.totalOpens || 0}</div>
                          <div className="text-xs text-blue-600">Total Opens</div>
                          <div className="text-xs text-gray-500">({emailInteractions.stats?.uniqueOpens || 0} unique)</div>
                        </div>
                        <div className="text-center p-4 bg-green-50 rounded-lg" data-testid="email-clicks-stat">
                          <MousePointerClick className="h-6 w-6 text-green-500 mx-auto mb-2" />
                          <div className="text-2xl font-bold text-green-700">{emailInteractions.stats?.totalClicks || 0}</div>
                          <div className="text-xs text-green-600">Total Clicks</div>
                          <div className="text-xs text-gray-500">({emailInteractions.stats?.uniqueClicks || 0} unique)</div>
                        </div>
                        <div className="text-center p-4 bg-purple-50 rounded-lg" data-testid="email-delivered-stat">
                          <Mail className="h-6 w-6 text-purple-500 mx-auto mb-2" />
                          <div className="text-2xl font-bold text-purple-700">{emailInteractions.stats?.totalDelivered || 0}</div>
                          <div className="text-xs text-purple-600">Delivered</div>
                        </div>
                        <div className="text-center p-4 bg-amber-50 rounded-lg" data-testid="email-issues-stat">
                          <AlertTriangle className="h-6 w-6 text-amber-500 mx-auto mb-2" />
                          <div className="text-2xl font-bold text-amber-700">
                            {(emailInteractions.stats?.bounces || 0) + (emailInteractions.stats?.spamReports || 0)}
                          </div>
                          <div className="text-xs text-amber-600">Issues</div>
                          <div className="text-xs text-gray-500">
                            ({emailInteractions.stats?.bounces || 0} bounces, {emailInteractions.stats?.spamReports || 0} spam)
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4 pt-4 border-t">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm text-gray-600">Open Rate</span>
                            <span className="text-sm font-semibold">{((emailInteractions.engagement?.openRate || 0) * 100).toFixed(1)}%</span>
                          </div>
                          <Progress value={(emailInteractions.engagement?.openRate || 0) * 100} className="h-2" />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm text-gray-600">Click Rate</span>
                            <span className="text-sm font-semibold">{((emailInteractions.engagement?.clickRate || 0) * 100).toFixed(1)}%</span>
                          </div>
                          <Progress value={(emailInteractions.engagement?.clickRate || 0) * 100} className="h-2" />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-4 pt-4 border-t text-sm">
                        <div>
                          <p className="text-gray-600">Last Opened</p>
                          <p className="font-medium">
                            {emailInteractions.engagement?.lastOpenedAt 
                              ? formatDate(emailInteractions.engagement.lastOpenedAt) 
                              : 'Never'}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-600">Last Clicked</p>
                          <p className="font-medium">
                            {emailInteractions.engagement?.lastClickedAt 
                              ? formatDate(emailInteractions.engagement.lastClickedAt) 
                              : 'Never'}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-600">Engagement Level</p>
                          <Badge 
                            variant="outline"
                            className={`text-xs ${
                              emailInteractions.campaigns?.clicked?.length > 0 ? 'bg-green-100 text-green-800 border-green-300' :
                              emailInteractions.campaigns?.opened?.length > 2 ? 'bg-blue-100 text-blue-800 border-blue-300' :
                              emailInteractions.campaigns?.opened?.length > 0 ? 'bg-yellow-100 text-yellow-800 border-yellow-300' :
                              'bg-gray-100 text-gray-600 border-gray-300'
                            }`}
                          >
                            <TrendingUp className="h-3 w-3 mr-1" />
                            {emailInteractions.campaigns?.clicked?.length > 0 ? 'High' :
                             emailInteractions.campaigns?.opened?.length > 2 ? 'Medium' :
                             emailInteractions.campaigns?.opened?.length > 0 ? 'Low' : 'None'}
                          </Badge>
                        </div>
                      </div>

                      {emailInteractions.recentEvents && emailInteractions.recentEvents.length > 0 && (
                        <div className="pt-4 border-t">
                          <h4 className="text-sm font-medium mb-2">Recent Email Activity</h4>
                          <div className="space-y-2 max-h-40 overflow-y-auto">
                            {emailInteractions.recentEvents.slice(0, 5).map((event: any, index: number) => (
                              <div key={index} className="flex items-center justify-between text-xs p-2 bg-gray-50 rounded">
                                <div className="flex items-center gap-2">
                                  {event.eventType === 'open' && <MailOpen className="h-3 w-3 text-blue-500" />}
                                  {event.eventType === 'click' && <MousePointerClick className="h-3 w-3 text-green-500" />}
                                  {event.eventType === 'delivered' && <Mail className="h-3 w-3 text-purple-500" />}
                                  {event.eventType === 'bounce' && <AlertTriangle className="h-3 w-3 text-red-500" />}
                                  <span className="capitalize">{event.eventType}</span>
                                  {event.campaignName && (
                                    <span className="text-gray-500">- {event.campaignName}</span>
                                  )}
                                </div>
                                <span className="text-gray-400">{formatDate(event.timestamp)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-center text-gray-500 py-8" data-testid="no-email-engagement">
                      <MailOpen className="h-8 w-8 mx-auto mb-2 text-gray-400" />
                      <p>No email engagement data available</p>
                      <p className="text-xs mt-1">Email interactions will appear once emails are sent to this user</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Pixel Orders - Only show for loyalty users */}
              {(user._source === 'loyalty' || user.userType === 'loyalty') && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center space-x-2">
                      <ShoppingCart className="h-5 w-5" />
                      <span>Pixel Orders</span>
                      {(pixelOrders?.stats?.totalOrders ?? 0) > 0 && (
                        <Badge variant="secondary">{pixelOrders.stats.totalOrders}</Badge>
                      )}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {pixelOrders && pixelOrders.orders?.length > 0 ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-3 gap-4">
                          <div className="text-center p-4 bg-green-50 rounded-lg">
                            <div className="text-2xl font-bold text-green-700">
                              {formatCurrency(pixelOrders.stats?.totalSpent || 0)}
                            </div>
                            <div className="text-xs text-green-600">Total Spent</div>
                          </div>
                          <div className="text-center p-4 bg-blue-50 rounded-lg">
                            <div className="text-2xl font-bold text-blue-700">
                              {pixelOrders.stats?.totalOrders || 0}
                            </div>
                            <div className="text-xs text-blue-600">Orders</div>
                          </div>
                          <div className="text-center p-4 bg-purple-50 rounded-lg">
                            <div className="text-2xl font-bold text-purple-700">
                              {formatCurrency(pixelOrders.stats?.avgOrderValue || 0)}
                            </div>
                            <div className="text-xs text-purple-600">Avg Order Value</div>
                          </div>
                        </div>

                        <div className="pt-4 border-t">
                          <h4 className="text-sm font-medium mb-2">Recent Orders</h4>
                          <div className="space-y-2 max-h-40 overflow-y-auto">
                            {pixelOrders.orders.slice(0, 5).map((order: any) => (
                              <div key={order._id} className="flex items-center justify-between text-xs p-3 bg-gray-50 rounded">
                                <div className="flex items-center gap-3">
                                  <ShoppingCart className="h-4 w-4 text-gray-400" />
                                  <div>
                                    <span className="font-mono font-medium">{order.orderId}</span>
                                    {order.coupons?.length > 0 && (
                                      <Badge variant="outline" className="ml-2 text-xs">{order.coupons[0]}</Badge>
                                    )}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="font-medium">
                                    {order.currency !== 'EUR' && order.totalPriceEur ? (
                                      <>
                                        {formatCurrency(order.totalPriceEur)}
                                        <span className="text-gray-400 ml-1 text-xs">
                                          ({order.totalPrice.toFixed(2)} {order.currency})
                                        </span>
                                      </>
                                    ) : (
                                      formatCurrency(order.totalPrice)
                                    )}
                                  </div>
                                  <div className="text-gray-400">{formatDate(order.dateTime)}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center text-gray-500 py-8" data-testid="no-pixel-orders">
                        <ShoppingCart className="h-8 w-8 mx-auto mb-2 text-gray-400" />
                        <p>No pixel orders found</p>
                        <p className="text-xs mt-1">Orders from your e-commerce pixel will appear here once collected</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Consent Management */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Shield className="h-5 w-5" />
                    <span>Consent Management</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {(() => {
                    // Generate detailed consent structure based on your specification
                    const legacyConsents = (user as any)?.consents || {};
                    const rawSFConsents = (user as any)?.rawSFData?.sitefinityProfile || {};
                    const detailedConsents = [];
                    
                    // Check consent values from multiple sources
                    const getConsentValue = (legacyField: string, rawField: string) => {
                      return legacyConsents[legacyField] !== null && legacyConsents[legacyField] !== undefined
                        ? legacyConsents[legacyField] 
                        : rawSFConsents[rawField] !== null && rawSFConsents[rawField] !== undefined
                          ? rawSFConsents[rawField]
                          : false;
                    };

                    // Helper function to check if source data exists
                    const checkSourceData = (sourceList: string[]) => {
                      const hasData: any = {};
                      sourceList.forEach(source => {
                        // Check different source types
                        if (source === "newsletter_signup_form") {
                          hasData[source] = (user as any).source === "newsletter" || Boolean(user.email);
                        } else if (source === "loyalty_signup_form") {
                          hasData[source] = (user as any).userType === "loyalty" || Boolean((user as any).rawSFData?.sfUser);
                        } else if (source === "User_Profile") {
                          hasData[source] = Boolean((user as any).profile) || Boolean(user.firstName) || Boolean(user.lastName);
                        }
                      });
                      return hasData;
                    };

                    // Helper function to check if destination data exists
                    const checkDestinationData = (destList: string[]) => {
                      const hasData: any = {};
                      destList.forEach(dest => {
                        // Check different destination types based on user data
                        if (dest === "ActiveCampaign" || dest === "activecampaign") {
                          hasData[dest] = Boolean((user as any).metadata?.activecampaign) || Boolean(legacyConsents.consent_email);
                        } else if (dest === "Old_Sitefinity" || dest === "Old_sitefinity") {
                          hasData[dest] = Boolean((user as any).rawSFData?.sitefinityProfile);
                        } else if (dest === "Sitefinity" || dest === "sitefinity") {
                          hasData[dest] = Boolean((user as any).rawSFData?.sfUser);
                        } else if (dest === "Meta API" || dest === "meta api") {
                          hasData[dest] = Boolean((user as any).metadata?.facebook) || Boolean((user as any).preferences?.facebook);
                        } else if (dest.includes("Unsubscribe")) {
                          hasData[dest] = Boolean((user as any).preferences?.unsubscribe);
                        } else if (dest === "Analytics" || dest === "Tracking System") {
                          hasData[dest] = Boolean((user as any).events) || Boolean((user as any).analytics);
                        }
                      });
                      return hasData;
                    };

                    // 1. Membership Newsletter
                    const newsletterConsent = getConsentValue('newsletter_consent', 'newsletter_consent');
                    const sources1 = ["newsletter_signup_form"];
                    const destinations1 = ["ActiveCampaign", "Old_Sitefinity", "Sitefinity"];
                    detailedConsents.push({
                      type: "Membership Newsletter",
                      legalBasis: "acceptance of Terms&Conditions",
                      status: Boolean(newsletterConsent),
                      sources: sources1,
                      destinations: destinations1,
                      hasSourceData: checkSourceData(sources1),
                      hasDestinationData: checkDestinationData(destinations1)
                    });

                    // 2. Membership Loyalty
                    const loyaltyConsent = getConsentValue('consent', 'consent');
                    const sources2 = ["loyalty_signup_form"];
                    const destinations2 = ["Sitefinity"];
                    detailedConsents.push({
                      type: "Membership Loyalty",
                      legalBasis: "acceptance of Terms&Conditions",
                      status: Boolean(loyaltyConsent),
                      sources: sources2,
                      destinations: destinations2,
                      hasSourceData: checkSourceData(sources2),
                      hasDestinationData: checkDestinationData(destinations2)
                    });

                    // 3. Channel: Email (consent)
                    const emailConsent = getConsentValue('consent_email', 'consent_email');
                    const sources3 = ["newsletter_signup_form", "loyalty_signup_form"];
                    const destinations3 = ["Old_sitefinity", "ActiveCampaign", "Meta API"];
                    detailedConsents.push({
                      type: "Channel: Email",
                      legalBasis: "acceptance of Terms&Conditions",
                      status: Boolean(emailConsent),
                      sources: sources3,
                      destinations: destinations3,
                      hasSourceData: checkSourceData(sources3),
                      hasDestinationData: checkDestinationData(destinations3)
                    });

                    // 4. Channel: SMS (consent)
                    const smsConsent = getConsentValue('consent_sms', 'consent_sms');
                    const sources4 = ["newsletter_signup_form", "loyalty_signup_form"];
                    const destinations4 = ["sitefinity", "activecampaign", "meta api"];
                    detailedConsents.push({
                      type: "Channel: SMS",
                      legalBasis: "acceptance of Terms&Conditions",
                      status: Boolean(smsConsent),
                      sources: sources4,
                      destinations: destinations4,
                      hasSourceData: checkSourceData(sources4),
                      hasDestinationData: checkDestinationData(destinations4)
                    });

                    // 5. Channel: Email (un-subscribe)
                    const emailUnsubscribe = getConsentValue('unsubscribe_email', 'unsubscribe_email');
                    const sources5 = ["User_Profile"];
                    const destinations5 = ["Unsubscribe_form_email"];
                    detailedConsents.push({
                      type: "Channel: Email",
                      legalBasis: "un-subscribe",
                      status: Boolean(!emailUnsubscribe), // Inverted - true means not unsubscribed
                      sources: sources5,
                      destinations: destinations5,
                      hasSourceData: checkSourceData(sources5),
                      hasDestinationData: checkDestinationData(destinations5)
                    });

                    // 6. Channel: SMS (un-subscribe)  
                    const smsUnsubscribe = getConsentValue('unsubscribe_sms', 'unsubscribe_sms');
                    const sources6 = ["User_Profile"];
                    const destinations6 = ["Unsubscribe_form_sms", "Infoip Unsubscribe"];
                    detailedConsents.push({
                      type: "Channel: SMS",
                      legalBasis: "un-subscribe",
                      status: Boolean(!smsUnsubscribe), // Inverted - true means not unsubscribed
                      sources: sources6,
                      destinations: destinations6,
                      hasSourceData: checkSourceData(sources6),
                      hasDestinationData: checkDestinationData(destinations6)
                    });

                    // 7. Tracking
                    const trackingConsent = !getConsentValue('request_delete', 'request_delete'); // Inverted logic
                    const sources7 = ["loyalty_signup_form"];
                    const destinations7 = ["Analytics", "Tracking System"];
                    detailedConsents.push({
                      type: "Tracking",
                      legalBasis: "acceptance of Terms&Conditions",
                      status: Boolean(trackingConsent),
                      sources: sources7,
                      destinations: destinations7,
                      hasSourceData: checkSourceData(sources7),
                      hasDestinationData: checkDestinationData(destinations7)
                    });
                    
                    return (
                      <div className="overflow-x-auto">
                        <table className="w-full border border-gray-200 rounded-lg text-sm" data-testid="consent-table">
                          <thead>
                            <tr className="bg-gray-50 border-b border-gray-200">
                              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-r">Type</th>
                              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-r">Legal Basis</th>
                              <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider border-r">Status</th>
                              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-r">Sources</th>
                              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Destinations</th>
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {detailedConsents.map((consent: any, index: number) => (
                              <tr key={index} className={index % 2 === 0 ? "bg-white" : "bg-gray-50"} data-testid={`consent-row-${index}`}>
                                <td className="px-4 py-3 text-sm font-medium text-gray-900 border-r">
                                  {consent.type}
                                </td>
                                <td className="px-4 py-3 text-sm text-gray-900 border-r">
                                  {consent.legalBasis}
                                </td>
                                <td className="px-4 py-3 text-center border-r" data-testid={`consent-status-${index}`}>
                                  <div className="flex items-center justify-center space-x-2">
                                    {consent.status ? (
                                      <CheckCircle className="h-4 w-4 text-green-500" />
                                    ) : (
                                      <XCircle className="h-4 w-4 text-red-500" />
                                    )}
                                    <Badge 
                                      variant="outline" 
                                      className={`text-xs font-semibold ${consent.status ? 'bg-green-100 text-green-800 border-green-300' : 'bg-red-100 text-red-800 border-red-300'}`}
                                    >
                                      {consent.status ? 'TRUE' : 'FALSE'}
                                    </Badge>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-sm text-gray-700 border-r">
                                  <div className="flex flex-wrap gap-1">
                                    {consent.sources && consent.sources.length > 0 
                                      ? consent.sources.map((source: string, idx: number) => {
                                          // Check if source actually exists in user data
                                          const hasSourceData = consent.hasSourceData && consent.hasSourceData[source];
                                          return (
                                            <Badge 
                                              key={idx} 
                                              variant="secondary" 
                                              className={`text-xs ${hasSourceData ? 'bg-blue-100 text-blue-800 border-blue-300' : 'bg-gray-100 text-gray-600 border-gray-300'}`}
                                            >
                                              {source}
                                            </Badge>
                                          );
                                        })
                                      : <span className="text-gray-400">-</span>
                                    }
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-sm text-gray-700">
                                  <div className="flex flex-wrap gap-1">
                                    {consent.destinations && consent.destinations.length > 0 
                                      ? consent.destinations.map((dest: string, idx: number) => {
                                          // Check if destination actually exists in user data
                                          const hasDestData = consent.hasDestinationData && consent.hasDestinationData[dest];
                                          return (
                                            <Badge 
                                              key={idx} 
                                              variant="outline" 
                                              className={`text-xs ${hasDestData ? 'bg-purple-100 text-purple-800 border-purple-300' : 'bg-gray-100 text-gray-600 border-gray-300'}`}
                                            >
                                              {dest}
                                            </Badge>
                                          );
                                        })
                                      : <span className="text-gray-400">-</span>
                                    }
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>

              {/* Activity Timeline */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Calendar className="h-5 w-5" />
                    <span>Activity Timeline</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="text-center p-4 bg-gray-50 rounded">
                      <div className="text-sm text-gray-600 mb-1">Created</div>
                      <div className="font-medium">{user.createdAt ? formatDate(user.createdAt) : 'N/A'}</div>
                    </div>
                    <div className="text-center p-4 bg-gray-50 rounded">
                      <div className="text-sm text-gray-600 mb-1">Last Modified</div>
                      <div className="font-medium">{user.lastModified ? formatDate(user.lastModified) : 'N/A'}</div>
                    </div>
                    <div className="text-center p-4 bg-gray-50 rounded">
                      <div className="text-sm text-gray-600 mb-1">Last Login</div>
                      <div className="font-medium">{user.lastLogin ? formatDate(user.lastLogin) : 'N/A'}</div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Purchases */}
              <Card>
                <CardHeader>
                  <CardTitle>Purchase History ({purchases.length})</CardTitle>
                </CardHeader>
                <CardContent>
                  {purchases.length === 0 ? (
                    <div className="text-center text-gray-500 py-8">
                      <div className="text-gray-400 mb-2">
                        <Activity className="h-8 w-8 mx-auto" />
                      </div>
                      No purchases found
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {purchases.slice(0, 5).map((purchase, index) => (
                        <div key={index} className="flex justify-between items-center p-4 bg-gray-50 rounded-lg">
                          <div>
                            <div className="font-medium">{purchase.productName || purchase.id}</div>
                            <div className="text-sm text-gray-500">{formatDate(purchase.createdAt)}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-medium text-lg">{formatCurrency(purchase.amount || 0)}</div>
                            <Badge variant="outline">{purchase.status || "completed"}</Badge>
                          </div>
                        </div>
                      ))}
                      {purchases.length > 5 && (
                        <div className="text-center text-sm text-gray-500 py-2">
                          and {purchases.length - 5} more purchases...
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Recent Events */}
              <Card>
                <CardHeader>
                  <CardTitle>Recent Events ({events.length})</CardTitle>
                </CardHeader>
                <CardContent>
                  {events.length === 0 ? (
                    <div className="text-center text-gray-500 py-8">
                      <div className="text-gray-400 mb-2">
                        <Activity className="h-8 w-8 mx-auto" />
                      </div>
                      No events found
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {events.slice(0, 5).map((event, index) => (
                        <div key={index} className="flex justify-between items-center p-4 bg-gray-50 rounded-lg">
                          <div>
                            <div className="font-medium">{event.name}</div>
                            <div className="text-sm text-gray-500">{formatDate(event.createdAt)}</div>
                          </div>
                          <div className="text-right">
                            <Badge variant="outline">{event.category || "general"}</Badge>
                          </div>
                        </div>
                      ))}
                      {events.length > 5 && (
                        <div className="text-center text-sm text-gray-500 py-2">
                          and {events.length - 5} more events...
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}