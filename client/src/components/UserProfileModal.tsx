import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Calendar, DollarSign, Package, User as UserIcon, Phone, MapPin, Building, Globe, CheckCircle, XCircle, Database, Info } from "lucide-react";
import { getPhoneNumberInfo } from "@/utils/phoneUtils";
import { fetchUser, fetchUserHistory, fetchUserEvents, fetchUserPurchases, fetchUserFinancial } from "@/lib/api";
import type { User, ProfileHistory, Event, Purchase, Financial } from "@shared/schema";

interface UserProfileModalProps {
  userId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function UserProfileModal({ userId, open, onOpenChange }: UserProfileModalProps) {
  const [activeTab, setActiveTab] = useState("overview");

  // Phone formatting helper
  const formatPhoneForDisplay = (phone: string, countryCode?: string) => {
    const phoneInfo = getPhoneNumberInfo(phone, countryCode);
    return phoneInfo;
  };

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
                    {/* Contact Information */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center">
                          <Phone className="h-4 w-4 mr-2" />
                          Contact Details
                        </h4>
                        
                        {/* Phone with formatting */}
                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="text-sm text-gray-600">Phone Number</p>
                            {user?.phone ? (
                              <div className="space-y-1">
                                <p className="font-medium">{formatPhoneForDisplay(user.phone, user.address?.country).formatted}</p>
                                <div className="flex items-center space-x-2">
                                  {formatPhoneForDisplay(user.phone, user.address?.country).isValid ? (
                                    <Badge variant="secondary" className="bg-green-100 text-green-800 text-xs">
                                      <CheckCircle className="h-3 w-3 mr-1" />
                                      Valid
                                    </Badge>
                                  ) : (
                                    <Badge variant="secondary" className="bg-orange-100 text-orange-800 text-xs">
                                      <XCircle className="h-3 w-3 mr-1" />
                                      Needs validation
                                    </Badge>
                                  )}
                                  <Badge variant="outline" className="text-xs">
                                    {formatPhoneForDisplay(user.phone, user.address?.country).countryCode || 'Unknown'}
                                  </Badge>
                                </div>
                              </div>
                            ) : (
                              <p className="text-gray-500 italic">Not provided</p>
                            )}
                          </div>
                        </div>

                        {/* Location */}
                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="text-sm text-gray-600">Country</p>
                            {user?.address?.country ? (
                              <div className="flex items-center space-x-2">
                                <MapPin className="h-4 w-4 text-blue-500" />
                                <span className="font-medium uppercase">{user.address.country}</span>
                              </div>
                            ) : (
                              <p className="text-gray-500 italic">Not provided</p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center">
                          <Building className="h-4 w-4 mr-2" />
                          Professional Info
                        </h4>
                        
                        {/* Company */}
                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="text-sm text-gray-600">Company</p>
                            <p className="font-medium">{(user as any)?.profile?.company || 'Not provided'}</p>
                          </div>
                        </div>

                        {/* Job Title */}
                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="text-sm text-gray-600">Job Title</p>
                            <p className="font-medium">{(user as any)?.profile?.jobTitle || 'Not provided'}</p>
                          </div>
                        </div>

                        {/* Industry */}
                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="text-sm text-gray-600">Industry</p>
                            <p className="font-medium">{(user as any)?.profile?.industry || 'Not provided'}</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Preferences & Consent */}
                    <div className="space-y-4">
                      <h4 className="font-semibold text-gray-900 flex items-center">
                        <Globe className="h-4 w-4 mr-2" />
                        Preferences & Consent
                      </h4>
                      
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="text-sm text-gray-600">Newsletter</p>
                            <div className="flex items-center space-x-2">
                              {user?.preferences?.newsletter ? (
                                <CheckCircle className="h-4 w-4 text-green-500" />
                              ) : (
                                <XCircle className="h-4 w-4 text-red-500" />
                              )}
                              <span className="font-medium">
                                {user?.preferences?.newsletter ? 'Subscribed' : 'Not subscribed'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="text-sm text-gray-600">Marketing</p>
                            <div className="flex items-center space-x-2">
                              {user?.preferences?.marketing ? (
                                <CheckCircle className="h-4 w-4 text-green-500" />
                              ) : (
                                <XCircle className="h-4 w-4 text-red-500" />
                              )}
                              <span className="font-medium">
                                {user?.preferences?.marketing ? 'Opted in' : 'Opted out'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div>
                            <p className="text-sm text-gray-600">Language</p>
                            <p className="font-medium uppercase">{(user as any)?.profile?.language || 'EN'}</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Data Completeness & Metadata */}
                    {(user as any)?.metadata && (
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center">
                          <Database className="h-4 w-4 mr-2" />
                          Data Quality & Source
                        </h4>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-4 bg-blue-50 rounded-lg">
                            <h5 className="font-medium text-blue-900 mb-2">Data Completeness</h5>
                            <div className="space-y-2">
                              {(user as any).metadata.dataCompleteness?.hasPhone && (
                                <Badge className="bg-green-100 text-green-800 mr-2">
                                  <CheckCircle className="h-3 w-3 mr-1" />
                                  Phone verified
                                </Badge>
                              )}
                              {(user as any).metadata.dataCompleteness?.hasName && (
                                <Badge className="bg-green-100 text-green-800 mr-2">
                                  <CheckCircle className="h-3 w-3 mr-1" />
                                  Name complete
                                </Badge>
                              )}
                              {(user as any).metadata.dataCompleteness?.hasCompany && (
                                <Badge className="bg-green-100 text-green-800 mr-2">
                                  <CheckCircle className="h-3 w-3 mr-1" />
                                  Company info
                                </Badge>
                              )}
                              {(user as any).metadata.dataCompleteness?.hasJobTitle && (
                                <Badge className="bg-green-100 text-green-800 mr-2">
                                  <CheckCircle className="h-3 w-3 mr-1" />
                                  Job title
                                </Badge>
                              )}
                            </div>
                          </div>

                          <div className="p-4 bg-purple-50 rounded-lg">
                            <h5 className="font-medium text-purple-900 mb-2">Source Information</h5>
                            <div className="space-y-1">
                              <p className="text-sm">
                                <span className="text-gray-600">Source:</span> 
                                <span className="font-medium ml-1">{(user as any).metadata.source}</span>
                              </p>
                              <p className="text-sm">
                                <span className="text-gray-600">Synced:</span> 
                                <span className="font-medium ml-1">
                                  {(user as any).metadata.syncedAt 
                                    ? new Date((user as any).metadata.syncedAt).toLocaleDateString()
                                    : 'Unknown'
                                  }
                                </span>
                              </p>
                              <p className="text-sm">
                                <span className="text-gray-600">SF ID:</span> 
                                <span className="font-mono text-xs ml-1">{(user as any).metadata.originalSFId?.slice(-8)}</span>
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Account Dates */}
                    {user?.createdAt && (
                      <div className="pt-4 border-t">
                        <div className="flex items-center justify-between text-sm text-gray-500">
                          <span>Account created: {new Date(user.createdAt).toLocaleString()}</span>
                          {user.updatedAt && (
                            <span>Last updated: {new Date(user.updatedAt).toLocaleString()}</span>
                          )}
                        </div>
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
