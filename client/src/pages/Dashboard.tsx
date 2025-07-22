import { useQuery } from "@tanstack/react-query";
import { Users, ShoppingCart, Layers, DollarSign, Plus, Clock, UserPlus, Target, Database, Eye } from "lucide-react";
import Header from "@/components/Header";
import StatsCard from "@/components/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import type { DashboardStats } from "@shared/schema";

export default function Dashboard() {
  const { data: statsResponse, isLoading } = useQuery({
    queryKey: ["/api/dashboard/stats"],
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  const { data: activitiesResponse, isLoading: activitiesLoading } = useQuery({
    queryKey: ["/api/dashboard/activities"],
    refetchInterval: 60000, // Refresh every minute
  });

  const { data: topSegmentsResponse, isLoading: segmentsLoading } = useQuery({
    queryKey: ["/api/dashboard/top-segments"],
    refetchInterval: 300000, // Refresh every 5 minutes
  });

  const stats: DashboardStats = statsResponse?.data;
  const activities: any[] = activitiesResponse?.data || [];
  const topSegments: any[] = topSegmentsResponse?.data || [];

  return (
    <div className="flex-1 overflow-y-auto">
      <Header 
        title="Dashboard" 
        description="Monitor your customer data platform performance" 
      />

      <main className="p-6">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {isLoading ? (
            <>
              {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-32" />)}
            </>
          ) : (
            <>
              <StatsCard
                title="Total Users"
                value={stats?.totalUsers || 0}
                change={stats?.userGrowth ? `+${stats.userGrowth}% from last month` : undefined}
                icon={Users}
                iconColor="text-blue-600"
                trend="up"
              />
              <StatsCard
                title="Total Purchases"
                value={stats?.totalPurchases || 0}
                change={stats?.purchaseGrowth ? `+${stats.purchaseGrowth}% from last month` : undefined}
                icon={ShoppingCart}
                iconColor="text-green-600"
                trend="up"
              />
              <StatsCard
                title="Active Segments"
                value={stats?.activeSegments || 0}
                change={undefined}
                icon={Layers}
                iconColor="text-orange-600"
                trend="up"
              />
              <StatsCard
                title="Revenue"
                value={`$${(stats?.totalRevenue || 0).toLocaleString()}`}
                change={stats?.revenueGrowth ? `+${stats.revenueGrowth}% from last month` : undefined}
                icon={DollarSign}
                iconColor="text-pink-600"
                trend="up"
              />
            </>
          )}
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          {/* Recent Activities */}
          <div className="lg:col-span-2">
            <Card className="material-shadow-1">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Recent Activities</CardTitle>
                  <Button variant="ghost" size="sm">View All</Button>
                </div>
              </CardHeader>
              <CardContent>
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
                      <div key={activity.id} className="flex items-start space-x-3 p-3 bg-gray-50 rounded-lg">
                        <div className="flex-shrink-0">
                          {activity.type === 'user_registered' ? (
                            <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                              <UserPlus className="h-4 w-4 text-blue-600" />
                            </div>
                          ) : activity.type === 'segment_created' ? (
                            <div className="w-8 h-8 bg-orange-100 rounded-full flex items-center justify-center">
                              <Target className="h-4 w-4 text-orange-600" />
                            </div>
                          ) : activity.type === 'data_sync' ? (
                            <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center">
                              <Database className="h-4 w-4 text-green-600" />
                            </div>
                          ) : (
                            <div className="w-8 h-8 bg-purple-100 rounded-full flex items-center justify-center">
                              <Eye className="h-4 w-4 text-purple-600" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900">{activity.title}</p>
                          <p className="text-xs text-gray-600 mb-1">{activity.description}</p>
                          <p className="text-xs text-gray-500">
                            {new Date(activity.timestamp).toLocaleDateString()} at{' '}
                            {new Date(activity.timestamp).toLocaleTimeString()}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Top Segments */}
          <Card className="material-shadow-1">
            <CardHeader>
              <CardTitle>Top Performing Segments</CardTitle>
            </CardHeader>
            <CardContent>
              {segmentsLoading ? (
                <div className="space-y-4">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="p-3 bg-gray-50 rounded-lg">
                      <Skeleton className="h-4 w-3/4 mb-2" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  ))}
                </div>
              ) : topSegments.length === 0 ? (
                <div className="text-center py-8">
                  <Target className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500 font-medium">No segments created yet</p>
                  <p className="text-sm text-gray-400 mb-4">Create segments to analyze user performance</p>
                  <Button size="sm">Create Segment</Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {topSegments.map((segment) => (
                    <div key={segment.id} className="p-3 bg-gray-50 rounded-lg">
                      <div className="flex items-center justify-between mb-2">
                        <p className="font-medium text-gray-900 truncate">{segment.name}</p>
                        <Badge variant="outline" className="text-xs">
                          {segment.engagementRate}% engaged
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
                        <div>
                          <span className="font-medium">{segment.userCount.toLocaleString()}</span> users
                        </div>
                        <div>
                          <span className="font-medium">{segment.newsLetterSubscribers}</span> subscribed
                        </div>
                        <div>
                          <span className="font-medium">{segment.phoneNumbers}</span> with phone
                        </div>
                        <div>
                          <span className="font-medium">{segment.completeProfiles}</span> complete profiles
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <Button variant="ghost" className="w-full mt-4">
                View All Segments
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Recent Activities & Rule Engine */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent User Activities */}
          <Card className="material-shadow-1">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Recent User Activities</CardTitle>
                <Button variant="ghost" size="sm">View All</Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {/* Sample activities - would be fetched from API */}
                <div className="flex items-start space-x-3">
                  <div className="w-2 h-2 bg-blue-600 rounded-full mt-2"></div>
                  <div className="flex-1">
                    <p className="text-sm text-gray-900">
                      <span className="font-medium">John Doe</span> purchased{' '}
                      <span className="font-medium">Wireless Headphones</span>
                    </p>
                    <p className="text-xs text-gray-500 mt-1">2 minutes ago</p>
                  </div>
                  <span className="text-xs bg-green-100 text-green-800 px-2 py-1 rounded-full">
                    $129.99
                  </span>
                </div>

                <div className="flex items-start space-x-3">
                  <div className="w-2 h-2 bg-orange-600 rounded-full mt-2"></div>
                  <div className="flex-1">
                    <p className="text-sm text-gray-900">
                      <span className="font-medium">Sarah Wilson</span> liked{' '}
                      <span className="font-medium">Smart Watch Pro</span>
                    </p>
                    <p className="text-xs text-gray-500 mt-1">5 minutes ago</p>
                  </div>
                  <span className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full">
                    Wishlist
                  </span>
                </div>

                <div className="flex items-start space-x-3">
                  <div className="w-2 h-2 bg-pink-600 rounded-full mt-2"></div>
                  <div className="flex-1">
                    <p className="text-sm text-gray-900">
                      <span className="font-medium">Mike Johnson</span> abandoned cart with{' '}
                      <span className="font-medium">3 items</span>
                    </p>
                    <p className="text-xs text-gray-500 mt-1">12 minutes ago</p>
                  </div>
                  <span className="text-xs bg-red-100 text-red-800 px-2 py-1 rounded-full">
                    $245.50
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Quick Rule Builder */}
          <Card className="material-shadow-1">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Rule Engine</CardTitle>
                <Button>
                  <Plus className="h-4 w-4 mr-2" />
                  New Rule
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Create Quick Segment
                  </label>
                  <div className="space-y-3">
                    <p className="text-sm text-gray-500">
                      Use the Rule Engine page to create advanced segments with multiple conditions.
                    </p>
                    <Button variant="outline" className="w-full">
                      Go to Rule Engine
                    </Button>
                  </div>
                </div>

                <div className="pt-6 border-t border-gray-200">
                  <h4 className="text-sm font-medium text-gray-700 mb-3">Recent Segments</h4>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between py-2">
                      <div>
                        <p className="text-sm font-medium text-gray-900">VIP Customers Q4</p>
                        <p className="text-xs text-gray-500">1,234 users</p>
                      </div>
                      <div className="flex space-x-2">
                        <Button variant="ghost" size="sm">
                          Edit
                        </Button>
                        <Button variant="ghost" size="sm">
                          Export
                        </Button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between py-2">
                      <div>
                        <p className="text-sm font-medium text-gray-900">Inactive Users</p>
                        <p className="text-xs text-gray-500">856 users</p>
                      </div>
                      <div className="flex space-x-2">
                        <Button variant="ghost" size="sm">
                          Edit
                        </Button>
                        <Button variant="ghost" size="sm">
                          Export
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
