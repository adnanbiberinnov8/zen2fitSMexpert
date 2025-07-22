import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, Target, Eye, Database, ArrowUp, Clock } from 'lucide-react';
import { TomTailorPageHeader } from '@/components/TomTailorPageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import type { DashboardStats } from '@shared/schema';

export default function Dashboard() {
  const { data: statsResponse, isLoading } = useQuery({
    queryKey: ['/api/dashboard/stats'],
    refetchInterval: 30000,
  });

  const { data: activitiesResponse, isLoading: activitiesLoading } = useQuery({
    queryKey: ['/api/dashboard/activities'],
    refetchInterval: 60000,
  });

  const { data: topSegmentsResponse, isLoading: segmentsLoading } = useQuery({
    queryKey: ['/api/dashboard/top-segments'],
    refetchInterval: 300000,
  });

  const stats: DashboardStats = (statsResponse as any)?.data || {};
  const activities: any[] = (activitiesResponse as any)?.data || [];
  const topSegments: any[] = (topSegmentsResponse as any)?.data || [];

  return (
    <div className="min-h-screen bg-background">
      {/* Page Header */}
      <TomTailorPageHeader
        title="Tom Tailor CDP Dashboard"
        subtitle="Monitor your customer data platform performance"
      />

      {/* Dashboard Content */}
      <div className="tt-page-container py-6 space-y-6">
        
        {/* Key Metrics Grid */}
        <div className="tt-grid-4">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="tt-card">
                <Skeleton className="h-32" />
              </div>
            ))
          ) : (
            <>
              {/* Total Users */}
              <div className="tt-card p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-2xl font-bold tt-text-dark">
                    {((stats?.totalUsers || 0) / 1000).toFixed(1)}K
                  </div>
                  <Users className="h-8 w-8 text-blue-600" />
                </div>
                <h3 className="text-sm font-medium tt-text-dark mb-2">Total Customers</h3>
                <div className="flex items-center space-x-1 tt-text-muted text-xs">
                  <ArrowUp className="h-3 w-3 text-green-500" />
                  <span>+12% this month</span>
                </div>
              </div>

              {/* Active Segments */}
              <div className="tt-card p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-2xl font-bold tt-text-dark">{stats?.activeSegments || 0}</div>
                  <Target className="h-8 w-8 text-purple-600" />
                </div>
                <h3 className="text-sm font-medium tt-text-dark mb-2">Active Segments</h3>
                <div className="flex items-center space-x-1 tt-text-muted text-xs">
                  <ArrowUp className="h-3 w-3 text-green-500" />
                  <span>+8% this week</span>
                </div>
              </div>

              {/* Data Quality */}
              <div className="tt-card p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-2xl font-bold tt-text-dark">87%</div>
                  <Database className="h-8 w-8 text-green-600" />
                </div>
                <h3 className="text-sm font-medium tt-text-dark mb-2">Data Quality</h3>
                <div className="flex items-center space-x-1 tt-text-muted text-xs">
                  <ArrowUp className="h-3 w-3 text-green-500" />
                  <span>+3% improvement</span>
                </div>
              </div>

              {/* Engagement Rate */}
              <div className="tt-card p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-2xl font-bold tt-text-dark">64%</div>
                  <Eye className="h-8 w-8 text-orange-600" />
                </div>
                <h3 className="text-sm font-medium tt-text-dark mb-2">Engagement Rate</h3>
                <div className="flex items-center space-x-1 tt-text-muted text-xs">
                  <ArrowUp className="h-3 w-3 text-green-500" />
                  <span>+5% this month</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          
          {/* Recent Activities */}
          <Card className="tt-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Clock className="h-5 w-5" />
                <span>Recent Activities</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {activitiesLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-12" />
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  {activities.slice(0, 8).map((activity, index) => (
                    <div key={index} className="flex items-center justify-between py-2 border-b last:border-b-0">
                      <div className="flex-1">
                        <p className="text-sm tt-text-dark">{activity.description}</p>
                        <p className="text-xs tt-text-muted">{activity.timestamp}</p>
                      </div>
                      <Badge variant="secondary" className="text-xs">
                        {activity.type}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Top Performing Segments */}
          <Card className="tt-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Target className="h-5 w-5" />
                <span>Top Performing Segments</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {segmentsLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-16" />
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  {topSegments.slice(0, 5).map((segment, index) => (
                    <div key={index} className="flex items-center justify-between">
                      <div className="flex-1">
                        <h4 className="text-sm font-medium tt-text-dark">{segment.name}</h4>
                        <p className="text-xs tt-text-muted">{segment.userCount} customers</p>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-medium tt-text-dark">{segment.engagementRate}%</div>
                        <div className="text-xs tt-text-muted">engagement</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}