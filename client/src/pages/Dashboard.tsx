import { useQuery } from "@tanstack/react-query";
import { Users, ShoppingCart, Layers, DollarSign, Plus } from "lucide-react";
import Header from "@/components/Header";
import StatsCard from "@/components/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardStats } from "@shared/schema";

export default function Dashboard() {
  const { data: statsResponse, isLoading } = useQuery({
    queryKey: ["/api/dashboard/stats"],
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  const stats: DashboardStats = statsResponse?.data;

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
                change="3 new segments"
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
          {/* User Activity Chart */}
          <div className="lg:col-span-2">
            <Card className="material-shadow-1">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>User Activity Overview</CardTitle>
                  <div className="flex space-x-2">
                    <Button variant="default" size="sm">7D</Button>
                    <Button variant="ghost" size="sm">30D</Button>
                    <Button variant="ghost" size="sm">90D</Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-64 bg-gray-50 rounded-lg flex items-center justify-center border-2 border-dashed border-gray-300">
                  <div className="text-center">
                    <div className="w-16 h-16 bg-gray-200 rounded-lg flex items-center justify-center mx-auto mb-4">
                      <ShoppingCart className="h-8 w-8 text-gray-400" />
                    </div>
                    <p className="text-gray-500 font-medium">User Activity Chart</p>
                    <p className="text-sm text-gray-400">Events, Purchases, Interactions over time</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Top Segments */}
          <Card className="material-shadow-1">
            <CardHeader>
              <CardTitle>Top Performing Segments</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {/* Sample segments - would be fetched from API */}
                <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div>
                    <p className="font-medium text-gray-900">High Value Customers</p>
                    <p className="text-sm text-gray-600">2,456 users</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-green-600">$456K</p>
                    <p className="text-xs text-gray-500">12.5% CVR</p>
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div>
                    <p className="font-medium text-gray-900">Frequent Shoppers</p>
                    <p className="text-sm text-gray-600">5,892 users</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-green-600">$234K</p>
                    <p className="text-xs text-gray-500">8.3% CVR</p>
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div>
                    <p className="font-medium text-gray-900">Cart Abandoners</p>
                    <p className="text-sm text-gray-600">1,234 users</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-orange-600">$89K</p>
                    <p className="text-xs text-gray-500">3.2% CVR</p>
                  </div>
                </div>
              </div>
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
