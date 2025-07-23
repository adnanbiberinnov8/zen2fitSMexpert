import { useState, useMemo, useEffect, useRef } from "react";
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { User, Search, Filter, Calendar, Mail, Phone, MapPin, Tag } from "lucide-react";
import Header from "@/components/Header";
import UserProfileModal from "@/components/UserProfileModal";

import { SyncButton } from "@/components/SyncButton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

import type { User as UserType } from "@shared/schema";
import { getPhoneNumberInfo } from "@/utils/phoneUtils";

interface FilterState {
  hasPhone: boolean | null;
  hasName: boolean | null;
  newsletter: boolean | null;
  marketing: boolean | null;
  sms: boolean | null;
  dateRange: string;
  source: string;
  country: string;
  interest: string;
  hasInterests: boolean | null;
}

export default function UserProfiles() {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<string>("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [displayPage, setDisplayPage] = useState(0);
  const [filters, setFilters] = useState<FilterState>({
    hasPhone: null,
    hasName: null,
    newsletter: null,
    marketing: null,
    sms: null,
    dateRange: "all",
    source: "all",
    country: "all",
    interest: "all",
    hasInterests: null
  });

  const observerTarget = useRef(null);
  const ITEMS_PER_PAGE = 10;
  const { toast } = useToast();
  const queryClient = useQueryClient();

  

  // Phone formatting helper
  const formatPhoneForDisplay = (phone: string, countryCode?: string) => {
    const phoneInfo = getPhoneNumberInfo(phone, countryCode);
    return phoneInfo.formatted || phone;
  };

  // Load all users for search functionality
  const {
    data: allUsersData,
    isLoading,
    refetch
  } = useQuery({
    queryKey: ["/api/users/all"],
    queryFn: async () => {
      // Load all users with phone priority ordering to show enriched data first
      const response = await fetch("/api/users?limit=5000&sortBy=phone&sortOrder=desc");
      return response.json();
    },
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  // Get dashboard stats for consistent total count
  const { data: statsData } = useQuery({
    queryKey: ["/api/dashboard/stats"],
    staleTime: 30 * 1000, // Cache for 30 seconds
  });

  const allUsers: UserType[] = useMemo(() => {
    return allUsersData?.data || [];
  }, [allUsersData]);

  // Get total user count from dashboard stats (consistent with Dashboard)
  const totalUserCount = (statsData as any)?.data?.totalUsers || allUsers.length;

  // Get stats 
  const stats = allUsersData?.stats;

  // Reset display page when search or filters change
  useEffect(() => {
    setDisplayPage(0);
  }, [searchTerm, filters, sortBy, sortOrder]);

  const filteredAndSortedUsers = useMemo(() => {
    let filtered = allUsers.filter(user => {
      // Text search across all loaded users
      const searchMatch = !searchTerm || 
        user.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (user.firstName && user.firstName.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (user.lastName && user.lastName.toLowerCase().includes(searchTerm.toLowerCase()));

      if (!searchMatch) return false;

      // Filter by phone
      if (filters.hasPhone !== null) {
        const hasPhone = !!(user.phone || (user as any)?.rawSFData?.sitefinityProfile?.phone);
        if (filters.hasPhone !== hasPhone) return false;
      }

      // Filter by complete name
      if (filters.hasName !== null) {
        const hasName = !!(user.firstName && user.lastName);
        if (filters.hasName !== hasName) return false;
      }

      // Filter by newsletter
      if (filters.newsletter !== null) {
        if (filters.newsletter !== user.preferences?.newsletter) return false;
      }

      // Filter by marketing
      if (filters.marketing !== null) {
        if (filters.marketing !== user.preferences?.marketing) return false;
      }

      // Filter by SMS consent
      if (filters.sms !== null) {
        if (filters.sms !== user.preferences?.sms) return false;
      }

      // Filter by country
      if (filters.country !== "all") {
        const userCountry = user.address?.country || (user as any)?.rawSFData?.sitefinityProfile?.country;
        if (filters.country !== userCountry) return false;
      }

      // Filter by interest
      if (filters.interest !== "all") {
        const userInterests = (user as any)?.interests || [];
        if (!userInterests.includes(filters.interest)) return false;
      }

      // Filter by has interests
      if (filters.hasInterests !== null) {
        const hasInterests = !!(user as any)?.interests && (user as any).interests.length > 0;
        if (filters.hasInterests !== hasInterests) return false;
      }

      // Filter by date range
      if (filters.dateRange !== "all") {
        const userDate = user.createdAt ? new Date(user.createdAt) : new Date();
        const now = new Date();
        const daysAgo = {
          "7d": 7,
          "30d": 30,
          "90d": 90,
          "1y": 365
        }[filters.dateRange];
        
        if (daysAgo) {
          const cutoffDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
          if (userDate < cutoffDate) return false;
        }
      }

      // Filter by source
      if (filters.source !== "all") {
        const userSource = (user as any)?.metadata?.source || 'unknown';
        if (filters.source !== userSource) return false;
      }

      return true;
    });

    // Apply sorting
    const sorted = [...filtered].sort((a, b) => {
      let aValue: any, bValue: any;

      switch (sortBy) {
        case "email":
          aValue = a.email;
          bValue = b.email;
          break;
        case "firstName":
          aValue = a.firstName || "";
          bValue = b.firstName || "";
          break;
        case "lastName":
          aValue = a.lastName || "";
          bValue = b.lastName || "";
          break;
        case "createdAt":
        default:
          aValue = a.createdAt ? new Date(a.createdAt) : new Date(0);
          bValue = b.createdAt ? new Date(b.createdAt) : new Date(0);
          break;
      }

      if (sortOrder === "asc") {
        return aValue > bValue ? 1 : -1;
      } else {
        return aValue < bValue ? 1 : -1;
      }
    });

    return sorted;
  }, [allUsers, searchTerm, filters, sortBy, sortOrder]);

  // Get users to display (paginated from filtered results)  
  const users = useMemo(() => {
    const startIndex = displayPage * ITEMS_PER_PAGE;
    return filteredAndSortedUsers.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredAndSortedUsers, displayPage]);

  const hasNextPage = (displayPage + 1) * ITEMS_PER_PAGE < filteredAndSortedUsers.length;
  const hasPrevPage = displayPage > 0;

  const clearFilters = () => {
    setFilters({
      hasPhone: null,
      hasName: null,
      newsletter: null,
      marketing: null,
      sms: null,
      dateRange: "all",
      source: "all",
      country: "all",
      interest: "all",
      hasInterests: null
    });
    setSearchTerm("");
  };

  

  return (
    <div className="dashboard-bg min-h-screen">
      <div className="p-6">
        {/* Header */}
        <div className="mb-8 flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-bold mb-2 text-[#000000]">User Profiles</h1>
            <p className="text-[#707070cc]">View and manage customer profiles with advanced filtering and search</p>
          </div>
          <div className="flex items-center space-x-3 flex-shrink-0 ml-4">
            <SyncButton onSyncComplete={() => refetch()} />
          </div>
        </div>

        {/* Modern Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="modern-card border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="text-2xl font-bold text-gray-800">{((totalUserCount || 0) / 1000).toFixed(1)}K</div>
              <User className="h-8 w-8 text-purple-600" />
            </div>
            <div className="text-sm text-gray-600 mb-3">Total Users</div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div className="progress-bar-purple h-2 rounded-full" style={{ width: '75%' }}></div>
            </div>
            <div className="text-xs text-gray-500 mt-2">{totalUserCount.toLocaleString()} in database</div>
          </div>

          <div className="modern-card border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="text-2xl font-bold text-gray-800">{((filteredAndSortedUsers.length || 0) / 1000).toFixed(1)}K</div>
              <Search className="h-8 w-8 text-blue-600" />
            </div>
            <div className="text-sm text-gray-600 mb-3">Filtered Results</div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div className="progress-bar-blue h-2 rounded-full" style={{ width: `${Math.min((filteredAndSortedUsers.length / Math.max(totalUserCount, 1)) * 100, 100)}%` }}></div>
            </div>
            <div className="text-xs text-gray-500 mt-2">{filteredAndSortedUsers.length.toLocaleString()} filtered</div>
          </div>

          <div className="modern-card border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="text-2xl font-bold text-gray-800">
                {(statsData as any)?.data?.phoneCoverage || 0}%
              </div>
              <Phone className="h-8 w-8 text-green-600" />
            </div>
            <div className="text-sm text-gray-600 mb-3">Phone Coverage</div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div 
                className="progress-bar-green h-2 rounded-full" 
                style={{ width: `${(statsData as any)?.data?.phoneCoverage || 0}%` }}
              ></div>
            </div>
            <div className="text-xs text-gray-500 mt-2">{((statsData as any)?.data?.usersWithPhone || 0).toLocaleString()} with phone</div>
          </div>

          <div className="modern-card border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="text-2xl font-bold text-gray-800">
                {Math.round((filteredAndSortedUsers.filter(u => u.preferences?.newsletter).length / Math.max(filteredAndSortedUsers.length, 1)) * 100)}%
              </div>
              <Mail className="h-8 w-8 text-orange-600" />
            </div>
            <div className="text-sm text-gray-600 mb-3">Newsletter Subscribers</div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div 
                className="progress-bar-orange h-2 rounded-full" 
                style={{ width: `${(filteredAndSortedUsers.filter(u => u.preferences?.newsletter).length / Math.max(filteredAndSortedUsers.length, 1)) * 100}%` }}
              ></div>
            </div>
            <div className="text-xs text-gray-500 mt-2">{filteredAndSortedUsers.filter(u => u.preferences?.newsletter).length} subscribed</div>
          </div>

          <div className="modern-card border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="text-2xl font-bold text-gray-800">
                {Math.round((filteredAndSortedUsers.filter(u => u.preferences?.sms).length / Math.max(filteredAndSortedUsers.length, 1)) * 100)}%
              </div>
              <Phone className="h-8 w-8 text-purple-600" />
            </div>
            <div className="text-sm text-gray-600 mb-3">SMS Consent</div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div 
                className="bg-purple-500 h-2 rounded-full" 
                style={{ width: `${(filteredAndSortedUsers.filter(u => u.preferences?.sms).length / Math.max(filteredAndSortedUsers.length, 1)) * 100}%` }}
              ></div>
            </div>
            <div className="text-xs text-gray-500 mt-2">{filteredAndSortedUsers.filter(u => u.preferences?.sms).length} with SMS consent</div>
          </div>

          <div className="modern-card border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="text-2xl font-bold text-gray-800">
                {Math.round((filteredAndSortedUsers.filter(u => u.preferences?.marketing).length / Math.max(filteredAndSortedUsers.length, 1)) * 100)}%
              </div>
              <Tag className="h-8 w-8 text-blue-600" />
            </div>
            <div className="text-sm text-gray-600 mb-3">Marketing Consent</div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div 
                className="bg-blue-500 h-2 rounded-full" 
                style={{ width: `${(filteredAndSortedUsers.filter(u => u.preferences?.marketing).length / Math.max(filteredAndSortedUsers.length, 1)) * 100}%` }}
              ></div>
            </div>
            <div className="text-xs text-gray-500 mt-2">{filteredAndSortedUsers.filter(u => u.preferences?.marketing).length} with marketing consent</div>
          </div>
        </div>

        {/* Search and Controls */}
        <div className="modern-card mb-8">
          <div className="p-6 bg-[#fff]">
            <div className="flex flex-col space-y-4 lg:space-y-0 lg:flex-row lg:items-center lg:justify-between">
              {/* Left side - Search */}
              <div className="flex flex-1 items-center space-x-4 max-w-md">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                  <Input
                    placeholder="Search users by name, username, or email..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 bg-white/80"
                  />
                </div>
              </div>

              <div className="flex items-center space-x-3">
                <Sheet>
                  <SheetTrigger asChild>
                    <Button variant="outline" className="border-purple-500 text-purple-600 hover:bg-purple-50 text-left">
                      <Filter className="h-4 w-4 mr-2" />
                      Filters
                      {Object.values(filters).some(f => f !== null && f !== "all") && (
                        <Badge className="ml-2 h-5 w-5 rounded-full p-0 text-xs bg-purple-500">
                          {Object.values(filters).filter(f => f !== null && f !== "all").length}
                        </Badge>
                      )}
                    </Button>
                  </SheetTrigger>
                  <SheetContent>
                    <SheetHeader>
                      <SheetTitle>Advanced Filters</SheetTitle>
                    </SheetHeader>
                    <div className="py-6 space-y-6">
                      {/* Data Completeness Filters */}
                      <div>
                        <Label className="text-sm font-medium mb-3 block">Data Completeness</Label>
                        <div className="space-y-3">
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id="hasPhone"
                              checked={filters.hasPhone === true}
                              onCheckedChange={(checked) => 
                                setFilters(prev => ({ ...prev, hasPhone: checked ? true : null }))
                              }
                            />
                            <Label htmlFor="hasPhone" className="text-sm">Has Phone Number</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id="hasName"
                              checked={filters.hasName === true}
                              onCheckedChange={(checked) => 
                                setFilters(prev => ({ ...prev, hasName: checked ? true : null }))
                              }
                            />
                            <Label htmlFor="hasName" className="text-sm">Has First/Last Name</Label>
                          </div>
                        </div>
                      </div>

                      <Separator />

                      {/* Preference Filters */}
                      <div>
                        <Label className="text-sm font-medium mb-3 block">User Preferences</Label>
                        <div className="space-y-3">
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id="newsletter"
                              checked={filters.newsletter === true}
                              onCheckedChange={(checked) => 
                                setFilters(prev => ({ ...prev, newsletter: checked ? true : null }))
                              }
                            />
                            <Label htmlFor="newsletter" className="text-sm">Newsletter Subscribed</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id="marketing"
                              checked={filters.marketing === true}
                              onCheckedChange={(checked) => 
                                setFilters(prev => ({ ...prev, marketing: checked ? true : null }))
                              }
                            />
                            <Label htmlFor="marketing" className="text-sm">Marketing Consent</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id="sms"
                              checked={filters.sms === true}
                              onCheckedChange={(checked) => 
                                setFilters(prev => ({ ...prev, sms: checked ? true : null }))
                              }
                            />
                            <Label htmlFor="sms" className="text-sm">SMS Consent</Label>
                          </div>
                        </div>
                      </div>

                      <Separator />

                      {/* Date Range Filter */}
                      <div>
                        <Label className="text-sm font-medium">Registration Date</Label>
                        <Select value={filters.dateRange} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, dateRange: value }))
                        }>
                          <SelectTrigger className="mt-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Time</SelectItem>
                            <SelectItem value="7">Last 7 days</SelectItem>
                            <SelectItem value="30">Last 30 days</SelectItem>
                            <SelectItem value="90">Last 90 days</SelectItem>
                            <SelectItem value="365">Last year</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <Separator />

                      {/* Country Filter */}
                      <div>
                        <Label className="text-sm font-medium">Country</Label>
                        <Select value={filters.country} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, country: value }))
                        }>
                          <SelectTrigger className="mt-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Countries</SelectItem>
                            <SelectItem value="hr">Croatia (HR)</SelectItem>
                            <SelectItem value="ro">Romania (RO)</SelectItem>
                            <SelectItem value="sl">Slovenia (SL)</SelectItem>
                            <SelectItem value="rs">Serbia (RS)</SelectItem>
                            <SelectItem value="sr">Serbia (SR)</SelectItem>
                            <SelectItem value="ba">Bosnia (BA)</SelectItem>
                            <SelectItem value="mk">Macedonia (MK)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <Separator />

                      {/* Interest Filters */}
                      <div>
                        <Label className="text-sm font-medium mb-3 block">User Interests</Label>
                        <div className="space-y-3">
                          <div className="flex items-center space-x-2">
                            <Checkbox
                              id="hasInterests"
                              checked={filters.hasInterests === true}
                              onCheckedChange={(checked) => 
                                setFilters(prev => ({ ...prev, hasInterests: checked ? true : null }))
                              }
                            />
                            <Label htmlFor="hasInterests" className="text-sm">Has Interests</Label>
                          </div>
                          <div>
                            <Label className="text-sm font-medium">Specific Interest</Label>
                            <Select value={filters.interest} onValueChange={(value) => 
                              setFilters(prev => ({ ...prev, interest: value }))
                            }>
                              <SelectTrigger className="mt-2">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">All Interests</SelectItem>
                                <SelectItem value="ttWomanInterest">Women's Interest</SelectItem>
                                <SelectItem value="ttManInterest">Men's Interest</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>

                      <Separator />

                      {/* Source Filter */}
                      <div>
                        <Label className="text-sm font-medium">Data Source</Label>
                        <Select value={filters.source} onValueChange={(value) => 
                          setFilters(prev => ({ ...prev, source: value }))
                        }>
                          <SelectTrigger className="mt-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Sources</SelectItem>
                            <SelectItem value="sf_users">SF Users</SelectItem>
                            <SelectItem value="sf_enriched">SF Enriched</SelectItem>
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
                
                
              </div>

              {/* Sort Controls */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-4">
                  <div className="flex items-center space-x-2">
                    <Label className="text-sm">Sort by:</Label>
                    <Select value={sortBy} onValueChange={setSortBy}>
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="createdAt">Date Joined</SelectItem>
                        <SelectItem value="name">Name</SelectItem>
                        <SelectItem value="email">Email</SelectItem>
                        <SelectItem value="username">Username</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Label className="text-sm">Order:</Label>
                    <Select value={sortOrder} onValueChange={(value: "asc" | "desc") => setSortOrder(value)}>
                      <SelectTrigger className="w-24">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="desc">Newest</SelectItem>
                        <SelectItem value="asc">Oldest</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="text-sm text-gray-500">
                  {filteredAndSortedUsers.length} users shown
                </div>
              </div>

              {/* Active Filters Display */}
              {(searchTerm || Object.values(filters).some(f => f !== null && f !== "all")) && (
                <div className="flex items-center space-x-2 pt-2 border-t">
                  <span className="text-sm text-gray-500">Active filters:</span>
                  {searchTerm && <Badge variant="secondary">Search: {searchTerm}</Badge>}
                  {filters.hasPhone === true && <Badge variant="secondary">Has Phone</Badge>}
                  {filters.hasName === true && <Badge variant="secondary">Has Name</Badge>}
                  {filters.newsletter === true && <Badge variant="secondary">Newsletter</Badge>}
                  {filters.marketing === true && <Badge variant="secondary">Marketing</Badge>}
                  {filters.sms === true && <Badge variant="secondary">SMS Consent</Badge>}
                  {filters.country !== "all" && <Badge variant="secondary">{filters.country.toUpperCase()}</Badge>}
                  {filters.interest !== "all" && <Badge variant="secondary">{filters.interest === "ttWomanInterest" ? "Women's Interest" : "Men's Interest"}</Badge>}
                  {filters.hasInterests === true && <Badge variant="secondary">Has Interests</Badge>}
                  {filters.dateRange !== "all" && <Badge variant="secondary">Last {filters.dateRange} days</Badge>}
                  {filters.source !== "all" && <Badge variant="secondary">{filters.source}</Badge>}
                  <Button onClick={clearFilters} variant="ghost" size="sm">Clear All</Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Users Grid */}
        {isLoading ? (
          <div className="space-y-4">
            <div className="animate-pulse">
              <div className="h-4 bg-gray-200 rounded w-1/4 mb-2"></div>
              <div className="h-3 bg-gray-200 rounded w-1/2"></div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(9)].map((_, i) => (
                <Skeleton key={i} className="h-48" />
              ))}
            </div>
          </div>
        ) : users.length === 0 ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="modern-card p-8 text-center">
              <User className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500">
                {searchTerm || Object.values(filters).some(f => f !== null && f !== "all") 
                  ? "No users found matching your filters" 
                  : "No users found. Try clicking 'Refresh DB' to load real user data."}
              </p>
              {(searchTerm || Object.values(filters).some(f => f !== null && f !== "all")) && (
                <Button onClick={clearFilters} variant="outline" className="mt-4 border-purple-500 text-purple-600 hover:bg-purple-50">
                  Clear Filters
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Users Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-6 min-h-0">
              {users.map((user) => (
                <div 
                  key={user._id} 
                  className="modern-card border border-gray-200 shadow-sm cursor-pointer hover:shadow-xl hover:border-gray-300 transition-all duration-300 transform hover:-translate-y-1"
                  onClick={() => setSelectedUserId(user._id!)}
                >
                  <div className="p-6">
                    <div className="flex items-center space-x-3 mb-4">
                      <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                        <span className="text-white font-semibold text-sm">
                          {user.firstName ? user.firstName[0] : user.username[0]}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-gray-900 truncate">
                          {user.firstName && user.lastName 
                            ? `${user.firstName} ${user.lastName}`
                            : user.username
                          }
                        </h3>
                        <p className="text-sm text-gray-500 truncate">{user.email}</p>
                      </div>
                      {(user as any)?.rawData?.source && (
                        <Badge variant="outline" className="text-xs">
                          {(user as any).rawData.source}
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-2 mb-4">
                      {user.phone && (
                        <div className="flex items-center text-sm text-gray-600">
                          <Phone className="h-4 w-4 mr-2 text-green-500" />
                          <span className="truncate">{formatPhoneForDisplay(user.phone, user.address?.country)}</span>
                        </div>
                      )}
                      
                      {user.address?.country && (
                        <div className="flex items-center text-sm text-gray-600">
                          <MapPin className="h-4 w-4 mr-2 text-blue-500" />
                          <span>{user.address.country.toUpperCase()}</span>
                        </div>
                      )}
                      
                      {(user as any)?.interests && (user as any).interests.length > 0 && (
                        <div className="flex items-center text-sm text-gray-600">
                          <Tag className="h-4 w-4 mr-2 text-purple-500" />
                          <span className="truncate">
                            {(user as any).interests.map((interest: string) => 
                              interest === "ttWomanInterest" ? "Women's Interest" : 
                              interest === "ttManInterest" ? "Men's Interest" : interest
                            ).join(", ")}
                          </span>
                        </div>
                      )}
                      
                      {(user as any)?.profile?.company && (
                        <div className="flex items-center text-sm text-gray-600">
                          <Tag className="h-4 w-4 mr-2 text-indigo-500" />
                          <span className="truncate">{(user as any).profile.company}</span>
                        </div>
                      )}
                      
                      {(user as any)?.profile?.jobTitle && (
                        <div className="flex items-center text-sm text-gray-600">
                          <Tag className="h-4 w-4 mr-2 text-orange-500" />
                          <span className="truncate">{(user as any).profile.jobTitle}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex space-x-1 flex-wrap">
                        {user.preferences?.newsletter && (
                          <Badge className="bg-green-100 text-green-800 text-xs px-2 py-1">
                            <Mail className="h-3 w-3 mr-1" />
                            Newsletter
                          </Badge>
                        )}
                        {user.preferences?.marketing && (
                          <Badge className="bg-blue-100 text-blue-800 text-xs px-2 py-1">
                            Marketing
                          </Badge>
                        )}
                        {user.preferences?.sms && (
                          <Badge className="bg-purple-100 text-purple-800 text-xs px-2 py-1">
                            SMS
                          </Badge>
                        )}
                      </div>
                      {user.createdAt && (
                        <div className="text-xs text-gray-500">
                          <Calendar className="h-3 w-3 inline mr-1" />
                          {new Date(user.createdAt).toLocaleDateString()}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination Controls */}
            {filteredAndSortedUsers.length > ITEMS_PER_PAGE && (
              <div className="flex items-center justify-between py-6">
                <div className="text-sm text-gray-600">
                  Showing {displayPage * ITEMS_PER_PAGE + 1}-{Math.min((displayPage + 1) * ITEMS_PER_PAGE, filteredAndSortedUsers.length)} of {filteredAndSortedUsers.length} users
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDisplayPage(displayPage - 1)}
                    disabled={!hasPrevPage}
                  >
                    Previous
                  </Button>
                  <span className="text-sm px-3">
                    {displayPage + 1} of {Math.ceil(filteredAndSortedUsers.length / ITEMS_PER_PAGE)}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDisplayPage(displayPage + 1)}
                    disabled={!hasNextPage}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
            
            {/* Search Results Info */}
            {users.length === 0 && filteredAndSortedUsers.length === 0 && searchTerm && (
              <div className="flex justify-center py-12">
                <div className="text-center text-gray-500">
                  <Search className="h-12 w-12 mx-auto mb-4 text-gray-400" />
                  <p className="text-lg font-medium">No users found</p>
                  <p className="text-sm">No users match your search criteria for "{searchTerm}"</p>
                </div>
              </div>
            )}
          </>
        )}

        {/* User Profile Modal */}
        <UserProfileModal
          userId={selectedUserId}
          open={!!selectedUserId}
          onOpenChange={(open) => !open && setSelectedUserId(null)}
        />
      </div>
    </div>
  );
}