import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Calendar, DollarSign, Package, User as UserIcon } from "lucide-react";
import { fetchUser, fetchUserHistory, fetchUserEvents, fetchUserPurchases, fetchUserFinancial } from "@/lib/api";
import type { User, ProfileHistory, Event, Purchase, Financial } from "@shared/schema";

interface UserProfileModalProps {
  userId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function UserProfileModal({ userId, open, onOpenChange }: UserProfileModalProps) {
  const [activeTab, setActiveTab] = useState("overview");

  const { data: userResponse, isLoading: userLoading } = useQuery({
    queryKey: ["/api/users", userId],
    enabled: !!userId && open,
  });

  const { data: historyResponse, isLoading: historyLoading } = useQuery({
    queryKey: ["/api/users", userId, "history"],
    enabled: !!userId && open && activeTab === "history",
  });

  const { data: eventsResponse, isLoading: eventsLoading } = useQuery({
    queryKey: ["/api/users", userId, "events"],
    enabled: !!userId && open && activeTab === "events",
  });

  const { data: purchasesResponse, isLoading: purchasesLoading } = useQuery({
    queryKey: ["/api/users", userId, "purchases"],
    enabled: !!userId && open && activeTab === "purchases",
  });

  const { data: financialResponse, isLoading: financialLoading } = useQuery({
    queryKey: ["/api/users", userId, "financial"],
    enabled: !!userId && open && activeTab === "overview",
  });

  if (!userId) return null;

  const user: User = (userResponse as any)?.data;
  const history: ProfileHistory[] = (historyResponse as any)?.data || [];
  const events: Event[] = (eventsResponse as any)?.data || [];
  const purchases: Purchase[] = (purchasesResponse as any)?.data || [];
  const financial: Financial = (financialResponse as any)?.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center space-x-3">
            {userLoading ? (
              <Skeleton className="h-6 w-48" />
            ) : (
              <>
                <UserIcon className="h-5 w-5" />
                <div>
                  <span>
                    {user?.firstName && user?.lastName 
                      ? `${user.firstName} ${user.lastName}` 
                      : user?.email
                    }
                  </span>
                  {user?.firstName && user?.lastName && (
                    <p className="text-sm text-gray-500 font-normal">{user?.email}</p>
                  )}
                </div>
              </>
            )}
          </DialogTitle>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-6">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="purchases">Purchases</TabsTrigger>
            <TabsTrigger value="history">Profile Changes</TabsTrigger>
            <TabsTrigger value="events">Events</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {financialLoading ? (
                <>
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                </>
              ) : (
                <>
                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center space-x-2">
                        <DollarSign className="h-4 w-4 text-green-600" />
                        <div>
                          <p className="text-sm text-gray-600">Total Spent</p>
                          <p className="text-lg font-bold">${financial?.totalSpent?.toFixed(2) || '0.00'}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center space-x-2">
                        <Package className="h-4 w-4 text-blue-600" />
                        <div>
                          <p className="text-sm text-gray-600">Orders</p>
                          <p className="text-lg font-bold">{financial?.orderCount || 0}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center space-x-2">
                        <Calendar className="h-4 w-4 text-purple-600" />
                        <div>
                          <p className="text-sm text-gray-600">Last Purchase</p>
                          <p className="text-sm font-medium">
                            {financial?.lastPurchaseDate 
                              ? new Date(financial.lastPurchaseDate).toLocaleDateString()
                              : 'Never'
                            }
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </>
              )}
            </div>

            {userLoading ? (
              <Skeleton className="h-32" />
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle>User Information</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-6">
                    {/* Standard Fields */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <p className="text-sm text-gray-600">Phone</p>
                        <p className="font-medium">{user?.phone || 'Not provided'}</p>
                      </div>
                      <div>
                        <p className="text-sm text-gray-600">Date of Birth</p>
                        <p className="font-medium">
                          {user?.dateOfBirth 
                            ? new Date(user.dateOfBirth).toLocaleDateString()
                            : 'Not provided'
                          }
                        </p>
                      </div>
                      {user?.address && (
                        <div className="md:col-span-2">
                          <p className="text-sm text-gray-600">Address</p>
                          <p className="font-medium">
                            {[user.address.street, user.address.city, user.address.state, user.address.zipCode]
                              .filter(Boolean)
                              .join(', ')
                            }
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Raw Data Fields */}
                    {(user as any)?.rawData && (
                      <div className="border-t pt-4">
                        <h4 className="text-sm font-medium text-gray-900 mb-3">
                          All Collected Data ({(user as any).rawData.source === 'sf_users' ? 'SF Users' : 'Manual Contacts'})
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100">
                          {Object.entries((user as any).rawData.data).map(([key, value]) => (
                            <div key={key} className="bg-gray-50 p-3 rounded-lg">
                              <p className="text-xs text-gray-600 uppercase tracking-wide font-medium">{key.replace(/[_*]/g, ' ')}</p>
                              <p className="text-sm font-mono break-words mt-1">
                                {value === null || value === undefined 
                                  ? <span className="text-gray-400 italic">null</span>
                                  : typeof value === 'object' 
                                    ? <pre className="text-xs whitespace-pre-wrap">{JSON.stringify(value, null, 2)}</pre>
                                    : <span className="text-gray-900">{String(value)}</span>
                                }
                              </p>
                            </div>
                          ))}
                        </div>
                        {(user as any).rawData.emittedAt && (
                          <p className="text-xs text-gray-500 mt-2">
                            Last synced: {new Date((user as any).rawData.emittedAt).toLocaleString()}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="purchases" className="space-y-4">
            {purchasesLoading ? (
              <div className="space-y-4">
                {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24" />)}
              </div>
            ) : purchases.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center">
                  <Package className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500">No purchases found</p>
                </CardContent>
              </Card>
            ) : (
              purchases.map((purchase) => (
                <Card key={purchase._id}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="font-medium">Order #{purchase.orderId}</p>
                        <p className="text-sm text-gray-500">
                          {new Date(purchase.purchaseDate).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-green-600">${purchase.totalAmount.toFixed(2)}</p>
                        <Badge variant={purchase.status === 'completed' ? 'default' : 'secondary'}>
                          {purchase.status}
                        </Badge>
                      </div>
                    </div>
                    <div className="space-y-1">
                      {purchase.products.map((product, idx) => (
                        <div key={idx} className="flex items-center justify-between text-sm">
                          <span>{product.name} × {product.quantity}</span>
                          <span>${product.price.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="history" className="space-y-4">
            {historyLoading ? (
              <div className="space-y-4">
                {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-20" />)}
              </div>
            ) : history.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center">
                  <Calendar className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500">No profile changes found</p>
                </CardContent>
              </Card>
            ) : (
              history.map((change) => (
                <Card key={change._id} className="border">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-gray-900">
                        {new Date(change.timestamp).toLocaleString()}
                      </span>
                      <Badge variant="secondary">{change.changeType}</Badge>
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center space-x-4">
                        <span className="text-sm text-gray-600 w-24">{change.field}:</span>
                        {change.changeType === 'update' ? (
                          <>
                            <span className="text-sm text-red-600 line-through">
                              {String(change.oldValue) || 'null'}
                            </span>
                            <ArrowRight className="text-gray-400 h-3 w-3" />
                            <span className="text-sm text-green-600">
                              {String(change.newValue) || 'null'}
                            </span>
                          </>
                        ) : (
                          <span className="text-sm text-gray-900">
                            {String(change.newValue) || 'null'}
                          </span>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="events" className="space-y-4">
            {eventsLoading ? (
              <div className="space-y-4">
                {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-16" />)}
              </div>
            ) : events.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center">
                  <Calendar className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500">No events found</p>
                </CardContent>
              </Card>
            ) : (
              events.map((event) => (
                <Card key={event._id}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">{event.eventName}</p>
                        <p className="text-sm text-gray-500">{event.eventType}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-gray-500">
                          {new Date(event.timestamp).toLocaleString()}
                        </p>
                        {event.source && (
                          <Badge variant="outline">{event.source}</Badge>
                        )}
                      </div>
                    </div>
                    {event.properties && Object.keys(event.properties).length > 0 && (
                      <div className="mt-2 text-xs text-gray-600">
                        <pre>{JSON.stringify(event.properties, null, 2)}</pre>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
