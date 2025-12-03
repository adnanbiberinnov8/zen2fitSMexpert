import { useQuery } from "@tanstack/react-query";
import { Users, ShoppingCart, Layers, Plus, Clock, UserPlus, Target, Database, Eye, Loader2, Mail, Send } from "lucide-react";
import { Link } from "wouter";
import Header from "@/components/Header";
import StatsCard from "@/components/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import type { DashboardStats } from "@shared/schema";

export default function Dashboard() {
  const { data: statsResponse, isLoading, isFetching } = useQuery({
    queryKey: ["/api/dashboard/stats"],
    refetchInterval: 30000, // Refresh every 30 seconds
    staleTime: 10000, // Consider data fresh for 10 seconds
    gcTime: 60000, // Keep in cache for 1 minute
    refetchOnWindowFocus: false, // Don't refetch on window focus for better performance
  });

  const { data: activitiesResponse, isLoading: activitiesLoading } = useQuery({
    queryKey: ["/api/dashboard/activities"],
    refetchInterval: 60000, // Refresh every minute
  });

  const { data: topCampaignsResponse, isLoading: campaignsLoading } = useQuery({
    queryKey: ["/api/campaigns"],
    refetchInterval: 300000, // Refresh every 5 minutes
  });

  const stats: DashboardStats = (statsResponse as any)?.data || {};
  const activities: any[] = (activitiesResponse as any)?.data || [];
  const topCampaigns: any[] = (topCampaignsResponse as any)?.data?.slice(0, 5) || [];

  return (
    <div className="flex-1 overflow-y-auto dashboard-bg">
      <div className="p-6">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold mb-2 text-[#000000] flex items-center gap-3">
              Dashboard
              {(isLoading || isFetching) && (
                <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
              )}
            </h1>
            <p className="text-[#5e5e5ecc]">Monitor your customer data platform performance</p>
          </div>
          {!isLoading && (
            <div className="flex items-center gap-3">
              <Link href="/users">
                <Button size="sm" variant="outline" className="bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100">
                  <Users className="h-4 w-4 mr-2" />
                  View All Users
                </Button>
              </Link>
              <div className="text-sm text-gray-500">
                Last updated: {new Date().toLocaleTimeString()}
              </div>
            </div>
          )}
        </div>

        {/* Modern Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {isLoading ? (
            <>
              {[...Array(4)].map((_, i) => (
                <div key={i} className="modern-card border border-gray-200 p-6">
                  <div className="flex items-center justify-between mb-4">
                    <Skeleton className="h-8 w-16" />
                    <Skeleton className="h-8 w-8 rounded" />
                  </div>
                  <Skeleton className="h-4 w-20 mb-3" />
                  <Skeleton className="h-2 w-full rounded-full mb-2" />
                  <Skeleton className="h-3 w-16" />
                </div>
              ))}
            </>
          ) : (
            <>
              <div className="modern-card border border-gray-200 p-6" data-testid="card-total-users">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-2xl font-bold text-gray-800">{((stats?.totalUsers || 0) / 1000).toFixed(0)}K</div>
                  <Users className="h-8 w-8 text-purple-600" />
                </div>
                <div className="text-sm text-gray-600 mb-3">Total Users</div>
                <div className="flex gap-2 text-xs mb-2">
                  <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200">
                    {((stats?.loyaltyUsers || 0) / 1000).toFixed(1)}K Loyalty
                  </Badge>
                  <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
                    {((stats?.newsletterUsers || 0) / 1000).toFixed(1)}K Newsletter
                  </Badge>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div className="h-2 rounded-full bg-gradient-to-r from-indigo-500 to-green-500" 
                       style={{ width: `${Math.min(100, ((stats?.totalUsers || 0) / 600000) * 100)}%` }}></div>
                </div>
              </div>

              <div className="modern-card border border-gray-200 p-6" data-testid="card-active-segments">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-2xl font-bold text-gray-800">{stats?.activeSegments || 0}</div>
                  <Target className="h-8 w-8 text-pink-600" />
                </div>
                <div className="text-sm text-gray-600 mb-3">Active Segments</div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div className="progress-bar-pink h-2 rounded-full" style={{ width: '64%' }}></div>
                </div>
                <div className="text-xs text-gray-500 mt-2">64% engagement</div>
              </div>

              <div className="modern-card border border-gray-200 p-6" data-testid="card-total-events">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-2xl font-bold text-gray-800">{stats?.totalEvents || 0}</div>
                  <Database className="h-8 w-8 text-blue-600" />
                </div>
                <div className="text-sm text-gray-600 mb-3">Total Events</div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div className="progress-bar-blue h-2 rounded-full" style={{ width: '45%' }}></div>
                </div>
                <div className="text-xs text-gray-500 mt-2">Event tracking active</div>
              </div>

              <div className="modern-card border border-gray-200 p-6" data-testid="card-total-purchases">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-2xl font-bold text-gray-800">{stats?.totalPurchases || 0}</div>
                  <ShoppingCart className="h-8 w-8 text-green-600" />
                </div>
                <div className="text-sm text-gray-600 mb-3">Total Purchases</div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div className="progress-bar-green h-2 rounded-full" style={{ width: '30%' }}></div>
                </div>
                <div className="text-xs text-gray-500 mt-2">Purchase tracking active</div>
              </div>
            </>
          )}
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          {/* Recent Activities */}
          <div className="lg:col-span-2">
            <div className="modern-card border border-gray-200">
              <div className="p-6 border-b border-gray-100">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-gray-800">Recent Activities</h3>
                  <Link href="/user-profiles">
                    <Button variant="ghost" size="sm" className="text-purple-600 hover:bg-purple-50">View All</Button>
                  </Link>
                </div>
              </div>
              <div className="p-6">
                {activitiesLoading ? (
                  <div className="space-y-4">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="flex items-center space-x-3">
                        <Skeleton className="h-10 w-10 rounded-full" />
                        <div className="flex-1">
                          <Skeleton className="h-4 w-3/4 mb-2" />
                          <Skeleton className="h-3 w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : activities.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-center">
                    <div>
                      <Clock className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                      <p className="text-gray-500 font-medium">No recent activities</p>
                      <p className="text-sm text-gray-400">Activities will appear here as users interact with the platform</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activities.map((activity) => (
                      <div key={activity.id} className="flex items-start space-x-3 p-3 bg-gradient-to-r from-gray-50 to-white rounded-lg border border-gray-200">
                        <div className="flex-shrink-0">
                          {activity.type === 'user_registered' ? (
                            <div className="w-10 h-10 bg-gradient-to-r from-blue-500 to-blue-600 rounded-full flex items-center justify-center">
                              <UserPlus className="h-5 w-5 text-white" />
                            </div>
                          ) : activity.type === 'segment_created' ? (
                            <div className="w-10 h-10 bg-gradient-to-r from-orange-500 to-pink-500 rounded-full flex items-center justify-center">
                              <Target className="h-5 w-5 text-white" />
                            </div>
                          ) : activity.type === 'data_sync' ? (
                            <div className="w-10 h-10 bg-gradient-to-r from-green-500 to-emerald-500 rounded-full flex items-center justify-center">
                              <Database className="h-5 w-5 text-white" />
                            </div>
                          ) : (
                            <div className="w-10 h-10 bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full flex items-center justify-center">
                              <Eye className="h-5 w-5 text-white" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-900">{activity.title}</p>
                          <p className="text-xs text-gray-600 mb-2">{activity.description}</p>
                          <p className="text-xs text-gray-500">
                            {new Date(activity.timestamp).toLocaleDateString()} at{' '}
                            {new Date(activity.timestamp).toLocaleTimeString()}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Recent Campaigns */}
          <div className="modern-card border border-gray-200">
            <div className="p-6 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-800">Recent Campaigns</h3>
            </div>
            <div className="p-6">
              {campaignsLoading ? (
                <div className="space-y-4">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="p-4 bg-gradient-to-r from-gray-50 to-white rounded-lg border border-gray-100">
                      <Skeleton className="h-4 w-3/4 mb-2" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  ))}
                </div>
              ) : topCampaigns.length === 0 ? (
                <div className="text-center py-8">
                  <Mail className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500 font-medium">No campaigns created yet</p>
                  <p className="text-sm text-gray-400 mb-4">Create campaigns to engage with your users</p>
                  <Link href="/campaigns/new">
                    <Button size="sm" className="bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:from-purple-600 hover:to-pink-600">
                      Create Campaign
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {topCampaigns.map((campaign, index) => (
                    <Link key={campaign._id} href={`/campaigns/${campaign._id}`}>
                      <div className="p-4 bg-gradient-to-r from-gray-50 to-white rounded-lg border border-gray-100 hover:border-gray-300 transition-colors cursor-pointer">
                        <div className="flex items-center justify-between mb-3">
                          <p className="font-semibold text-gray-900 truncate">{campaign.name}</p>
                          <div className={`px-3 py-1 rounded-full text-xs font-medium ${
                            campaign.status === 'completed' ? 'bg-gradient-to-r from-green-500 to-emerald-500 text-white' :
                            campaign.status === 'queued' ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white' :
                            campaign.status === 'draft' ? 'bg-gradient-to-r from-gray-500 to-gray-600 text-white' :
                            'bg-gradient-to-r from-purple-500 to-pink-500 text-white'
                          }`}>
                            {campaign.status}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="flex items-center">
                            <div className="w-2 h-2 bg-purple-500 rounded-full mr-2"></div>
                            <span className="text-gray-600">{campaign.recipient_count || 0} recipients</span>
                          </div>
                          <div className="flex items-center">
                            <div className="w-2 h-2 bg-blue-500 rounded-full mr-2"></div>
                            <span className="text-gray-600">{campaign.stats?.delivered || 0} delivered</span>
                          </div>
                          <div className="flex items-center">
                            <div className="w-2 h-2 bg-green-500 rounded-full mr-2"></div>
                            <span className="text-gray-600">{campaign.stats?.opens || 0} opens</span>
                          </div>
                          <div className="flex items-center">
                            <div className="w-2 h-2 bg-pink-500 rounded-full mr-2"></div>
                            <span className="text-gray-600">{campaign.stats?.clicks || 0} clicks</span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              <Link href="/campaigns">
                <Button variant="ghost" className="w-full mt-4 text-purple-600 hover:bg-purple-50">
                  View All Campaigns
                </Button>
              </Link>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="modern-card border border-gray-200 p-6 text-center">
            <div className="w-12 h-12 bg-gradient-to-r from-purple-500 to-pink-500 rounded-lg flex items-center justify-center mx-auto mb-4">
              <Mail className="h-6 w-6 text-white" />
            </div>
            <h3 className="font-semibold text-gray-800 mb-2">Create New Campaign</h3>
            <p className="text-sm text-gray-600 mb-4">
              Launch targeted email campaigns to engage your users
            </p>
            <Link href="/campaigns/new">
              <Button className="w-full bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:from-purple-600 hover:to-pink-600">
                Create Campaign
              </Button>
            </Link>
          </div>

          <div className="modern-card border border-gray-200 p-6 text-center">
            <div className="w-12 h-12 bg-gradient-to-r from-blue-500 to-cyan-500 rounded-lg flex items-center justify-center mx-auto mb-4">
              <ShoppingCart className="h-6 w-6 text-white" />
            </div>
            <h3 className="font-semibold text-gray-800 mb-2">Export Data</h3>
            <p className="text-sm text-gray-600 mb-4">
              Export user data and segments for external use
            </p>
            <Link href="/exports">
              <Button variant="outline" className="w-full border-blue-500 text-blue-600 hover:bg-blue-50">
                Export CSV
              </Button>
            </Link>
          </div>

          <div className="modern-card border border-gray-200 p-6 text-center">
            <div className="w-12 h-12 bg-gradient-to-r from-green-500 to-emerald-500 rounded-lg flex items-center justify-center mx-auto mb-4">
              <Target className="h-6 w-6 text-white" />
            </div>
            <h3 className="font-semibold text-gray-800 mb-2">Manage Segments</h3>
            <p className="text-sm text-gray-600 mb-4">
              Create and manage user segments for targeting
            </p>
            <Link href="/segments">
              <Button variant="outline" className="w-full border-green-500 text-green-600 hover:bg-green-50">
                View Segments
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
