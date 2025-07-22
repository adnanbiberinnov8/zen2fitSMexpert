import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { TomTailorPageHeader } from '@/components/TomTailorPageHeader';
import { TomTailorUserCard } from '@/components/TomTailorUserCard';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import UserProfileModal from '@/components/UserProfileModal';
import type { User as UserType } from '@shared/schema';

export default function UserProfiles() {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showFilter, setShowFilter] = useState(false);

  // Load users data
  const {
    data: allUsersData,
    isLoading,
    refetch
  } = useQuery({
    queryKey: ['/api/users/all'],
    queryFn: async () => {
      const response = await fetch('/api/users?limit=100');
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  // Get dashboard stats for total count
  const { data: statsData } = useQuery({
    queryKey: ['/api/dashboard/stats'],
    staleTime: 30 * 1000,
  });

  const allUsers: UserType[] = useMemo(() => {
    return allUsersData?.data || [];
  }, [allUsersData]);

  const totalUserCount = statsData?.data?.totalUsers || allUsers.length;

  // Filter users based on search
  const filteredUsers = useMemo(() => {
    if (!searchTerm) return allUsers;
    
    return allUsers.filter(user => {
      const searchLower = searchTerm.toLowerCase();
      return (
        user.username.toLowerCase().includes(searchLower) ||
        user.email.toLowerCase().includes(searchLower) ||
        (user.firstName && user.firstName.toLowerCase().includes(searchLower)) ||
        (user.lastName && user.lastName.toLowerCase().includes(searchLower))
      );
    });
  }, [allUsers, searchTerm]);

  return (
    <div className="min-h-screen bg-background">
      {/* Page Header */}
      <TomTailorPageHeader
        title="Customer Profiles"
        subtitle={`${totalUserCount.toLocaleString()} customers • ${filteredUsers.length} shown`}
        showFilter={true}
        showSort={true}
        onFilterClick={() => setShowFilter(!showFilter)}
      />

      {/* Search and Controls */}
      <div className="border-b bg-white">
        <div className="tt-page-container py-4">
          <div className="flex items-center space-x-4">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search customers..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            
            {/* Results count (like Tom Tailor product count) */}
            <div className="tt-text-muted text-sm">
              {filteredUsers.length} results
            </div>
          </div>
        </div>
      </div>

      {/* Customer Grid */}
      <div className="tt-page-container py-6">
        {isLoading ? (
          // Loading skeleton
          <div className="tt-grid-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="tt-card">
                <Skeleton className="aspect-square" />
                <div className="p-3 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredUsers.length > 0 ? (
          <div className="tt-grid-4">
            {filteredUsers.map((user) => (
              <TomTailorUserCard
                key={user._id}
                user={user}
                onClick={() => setSelectedUserId(user._id)}
              />
            ))}
          </div>
        ) : (
          // No results (like Tom Tailor empty state)
          <div className="text-center py-12">
            <div className="tt-text-muted">
              <p className="text-lg mb-2">No customers found</p>
              <p className="text-sm">Try adjusting your search terms</p>
            </div>
          </div>
        )}
      </div>

      {/* User Profile Modal */}
      {selectedUserId && (
        <UserProfileModal
          userId={selectedUserId}
          isOpen={!!selectedUserId}
          onClose={() => setSelectedUserId(null)}
        />
      )}
    </div>
  );
}