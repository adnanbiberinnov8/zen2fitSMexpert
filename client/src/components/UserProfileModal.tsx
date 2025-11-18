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
                    {(user as any)?.profile?.firstName && (user as any)?.profile?.lastName 
                      ? `${(user as any).profile.firstName} ${(user as any).profile.lastName}` 
                      : (user as any)?.profile?.displayName || user?.email
                    }
                  </span>
                  {((user as any)?.profile?.firstName || (user as any)?.profile?.displayName) && (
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
            {/* User Type & Source Banner */}
            {!userLoading && user && (
              <div className="bg-gradient-to-r from-blue-50 to-purple-50 p-4 rounded-lg border border-blue-200">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <p className="text-xs text-gray-600 mb-1">User Type</p>
                    <Badge variant="outline" className="bg-blue-100 text-blue-800 font-semibold">
                      {(user as any)?.userType === 'newsletter' ? 'Newsletter' : 'Loyalty'}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600 mb-1">Source</p>
                    <Badge variant="outline" className="bg-purple-100 text-purple-800 font-semibold">
                      {(user as any)?.source || (user as any)?.metadata?.source || 'Unknown'}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600 mb-1">Registration Date</p>
                    <p className="text-sm font-semibold text-gray-900">
                      {(user as any)?.rawSFData?.sfUser?.creation_date 
                        ? new Date((user as any).rawSFData.sfUser.creation_date).toLocaleDateString()
                        : (user as any)?.createdAt
                          ? new Date((user as any).createdAt).toLocaleDateString()
                          : 'Unknown'
                      }
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600 mb-1">User ID</p>
                    <p className="text-xs font-mono text-gray-700 truncate" title={(user as any)?._id}>
                      {(user as any)?._id}
                    </p>
                  </div>
                </div>
              </div>
            )}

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
                  <CardTitle>Complete User Data from all_users_v2</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-6">

                    {/* Basic User Information */}
                    <div className="space-y-4">
                      <h4 className="font-semibold text-gray-900 flex items-center border-b pb-2">
                        <UserIcon className="h-4 w-4 mr-2" />
                        Basic Information
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Email</p>
                          <p className="font-medium text-sm break-all">{user?.email || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">User ID</p>
                          <p className="font-mono text-xs break-all">{(user as any)?._id || (user as any)?.userId || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-blue-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">First Name</p>
                          <p className="font-medium text-sm">{(user as any)?.profile?.firstName || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-blue-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Last Name</p>
                          <p className="font-medium text-sm">{(user as any)?.profile?.lastName || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-blue-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Display Name</p>
                          <p className="font-medium text-sm">{(user as any)?.profile?.displayName || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-blue-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Nickname</p>
                          <p className="font-medium text-sm">{(user as any)?.profile?.nickname || (user as any)?.rawSFData?.sitefinityProfile?.profileData?.nickname || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-green-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Phone</p>
                          <p className="font-medium text-sm">{(user as any)?.contact?.phone || (user as any)?.phone || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-green-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Phone (Normalized)</p>
                          <p className="font-medium text-sm">{(user as any)?.contact?.phoneNormalized || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Date of Birth</p>
                          <p className="font-medium text-sm">
                            {(user as any)?.profile?.dateOfBirth 
                              ? new Date((user as any).profile.dateOfBirth).toLocaleDateString()
                              : 'Not provided'
                            }
                          </p>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Gender</p>
                          <p className="font-medium text-sm">{(user as any)?.profile?.gender || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Preferred Language</p>
                          <p className="font-medium text-sm uppercase">{(user as any)?.profile?.preferredLanguage || 'Not provided'}</p>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Email Verified</p>
                          <Badge variant={(user as any)?.security?.emailVerified ? "default" : "secondary"}>
                            {(user as any)?.security?.emailVerified ? 'Yes' : 'No'}
                          </Badge>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Phone Verified</p>
                          <Badge variant={(user as any)?.security?.phoneVerified ? "default" : "secondary"}>
                            {(user as any)?.security?.phoneVerified ? 'Yes' : 'No'}
                          </Badge>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600 mb-1">Account Status</p>
                          <Badge variant={(user as any)?.security?.accountStatus === 'active' ? "default" : "destructive"}>
                            {(user as any)?.security?.accountStatus || 'Unknown'}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    {/* Address Information */}
                    {(user as any)?.address && (
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center border-b pb-2">
                          <MapPin className="h-4 w-4 mr-2" />
                          Address Information
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Street</p>
                            <p className="font-medium text-sm">{(user as any).address.street || 'Not provided'}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">City</p>
                            <p className="font-medium text-sm">{(user as any).address.city || 'Not provided'}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">State / Region</p>
                            <p className="font-medium text-sm">{(user as any).address.state || (user as any).address.region || 'Not provided'}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Postal Code</p>
                            <p className="font-medium text-sm">{(user as any).address.postalCode || (user as any).address.zipCode || 'Not provided'}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Country</p>
                            <p className="font-medium text-sm uppercase">{(user as any).address.country || 'Not provided'}</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Contact & Social */}
                    {(user as any)?.contact && (
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center border-b pb-2">
                          <Phone className="h-4 w-4 mr-2" />
                          Contact & Social
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {(user as any).contact.alternativeEmail && (
                            <div className="p-3 bg-blue-50 rounded-lg">
                              <p className="text-xs text-gray-600 mb-1">Alternative Email</p>
                              <p className="font-medium text-sm break-all">{(user as any).contact.alternativeEmail}</p>
                            </div>
                          )}
                          {(user as any).contact.socialProfiles && (user as any).contact.socialProfiles.length > 0 && (
                            <div className="p-3 bg-blue-50 rounded-lg md:col-span-2">
                              <p className="text-xs text-gray-600 mb-2">Social Profiles</p>
                              <div className="flex flex-wrap gap-2">
                                {(user as any).contact.socialProfiles.map((profile: any, idx: number) => (
                                  <Badge key={idx} variant="outline" className="bg-blue-100">
                                    {profile.platform}: {profile.handle}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Activity & Engagement */}
                    {(user as any)?.activity && (
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center border-b pb-2">
                          <Calendar className="h-4 w-4 mr-2" />
                          Activity & Engagement
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-3 bg-purple-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Last Active</p>
                            <p className="font-medium text-sm">
                              {(user as any).activity.lastActiveAt 
                                ? new Date((user as any).activity.lastActiveAt).toLocaleString()
                                : 'Never'
                              }
                            </p>
                          </div>
                          <div className="p-3 bg-purple-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Session Count</p>
                            <p className="font-medium text-sm">{(user as any).activity.sessionCount || 0}</p>
                          </div>
                          <div className="p-3 bg-purple-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Page Views</p>
                            <p className="font-medium text-sm">{(user as any).activity.pageViews || 0}</p>
                          </div>
                          <div className="p-3 bg-purple-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Engagement Score</p>
                            <p className="font-medium text-sm">{(user as any).activity.engagementScore || 0}</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Profile Information */}
                    {user?.profile && (Object.keys(user.profile).length > 0) && (
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center border-b pb-2">
                          <Building className="h-4 w-4 mr-2" />
                          Professional Profile
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Company</p>
                            <p className="font-medium text-sm">{user.profile.company || 'Not provided'}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Job Title</p>
                            <p className="font-medium text-sm">{user.profile.jobTitle || 'Not provided'}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Industry</p>
                            <p className="font-medium text-sm">{user.profile.industry || 'Not provided'}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Language</p>
                            <p className="font-medium text-sm">{user.profile.language || 'Not provided'}</p>
                          </div>
                          {user.profile.bio && (
                            <div className="p-3 bg-gray-50 rounded-lg md:col-span-2">
                              <p className="text-xs text-gray-600 mb-1">Bio</p>
                              <p className="font-medium text-sm">{user.profile.bio}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* SF User Data */}
                    {(user as any)?.rawSFData?.sfUser && (
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center border-b pb-2">
                          <Database className="h-4 w-4 mr-2" />
                          SF User Data
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-3 bg-blue-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">SF User ID</p>
                            <p className="font-mono text-xs">{(user as any).rawSFData.sfUser.id || 'N/A'}</p>
                          </div>
                          <div className="p-3 bg-blue-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Username</p>
                            <p className="font-medium text-sm">{(user as any).rawSFData.sfUser.username || 'N/A'}</p>
                          </div>
                          <div className="p-3 bg-blue-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Email</p>
                            <p className="font-medium text-sm break-all">{(user as any).rawSFData.sfUser.email || 'N/A'}</p>
                          </div>
                          <div className="p-3 bg-blue-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Creation Date</p>
                            <p className="font-medium text-sm">
                              {(user as any).rawSFData.sfUser.creation_date 
                                ? new Date((user as any).rawSFData.sfUser.creation_date).toLocaleString()
                                : 'N/A'
                              }
                            </p>
                          </div>
                          <div className="p-3 bg-blue-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Last Modified</p>
                            <p className="font-medium text-sm">
                              {(user as any).rawSFData.sfUser.last_modified 
                                ? new Date((user as any).rawSFData.sfUser.last_modified).toLocaleString()
                                : 'N/A'
                              }
                            </p>
                          </div>
                          <div className="p-3 bg-blue-50 rounded-lg">
                            <p className="text-xs text-gray-600 mb-1">Is Logged In</p>
                            <Badge variant={user.rawSFData.sfUser.is_logged_in ? "default" : "secondary"}>
                              {(user as any).rawSFData.sfUser.is_logged_in ? 'Yes' : 'No'}
                            </Badge>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* SF User Profile Data */}
                    {(user as any)?.rawSFData?.userProfile && (
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-900 flex items-center border-b pb-2">
                          <Database className="h-4 w-4 mr-2" />
                          SF User Profile Data
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {Object.entries((user as any).rawSFData.userProfile).map(([key, value]) => (
                            <div key={key} className="p-3 bg-green-50 rounded-lg">
                              <p className="text-xs text-gray-600 mb-1">{key}</p>
                              <p className="font-medium text-sm break-all">
                                {value !== null && value !== undefined ? String(value) : 'N/A'}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}


                    {/* SF Sitefinity Profile Data */}
                    {(user as any)?.rawSFData?.sitefinityProfile && (
                      <div className="space-y-6">
                        <h4 className="font-semibold text-gray-900 flex items-center">
                          <Database className="h-4 w-4 mr-2" />
                          Complete SF Sitefinity Profile
                        </h4>
                        
                        {/* Personal Information */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div className="space-y-4">
                            <h5 className="font-medium text-gray-800">Personal Information</h5>
                            
                            <div className="space-y-3">
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600">Full Name</p>
                                <p className="font-medium">
                                  {(user as any).rawSFData.sitefinityProfile.first_name || ''} {(user as any).rawSFData.sitefinityProfile.last_name || ''}
                                </p>
                              </div>
                              
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600">Nickname</p>
                                <p className="font-medium">{(user as any).rawSFData.sitefinityProfile.nickname || 'Not provided'}</p>
                              </div>
                              
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600">Birthday</p>
                                <p className="font-medium">
                                  {(user as any).rawSFData.sitefinityProfile.birthday 
                                    ? new Date((user as any).rawSFData.sitefinityProfile.birthday).toLocaleDateString()
                                    : 'Not provided'
                                  }
                                </p>
                              </div>
                              
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600">Gender</p>
                                <p className="font-medium">{(user as any).rawSFData.sitefinityProfile.gender || 'Not provided'}</p>
                              </div>
                              
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600">About</p>
                                <p className="font-medium">{(user as any).rawSFData.sitefinityProfile.about || 'Not provided'}</p>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-4">
                            <h5 className="font-medium text-gray-800">Contact & Location</h5>
                            
                            <div className="space-y-3">
                              <div className="p-3 bg-blue-50 rounded-lg">
                                <p className="text-sm text-gray-600">Phone Number</p>
                                {(user as any).rawSFData.sitefinityProfile.phone ? (
                                  <div className="space-y-1">
                                    <p className="font-medium">{formatPhoneForDisplay((user as any).rawSFData.sitefinityProfile.phone, (user as any).rawSFData.sitefinityProfile.country).formatted}</p>
                                    <div className="flex items-center space-x-2">
                                      {formatPhoneForDisplay((user as any).rawSFData.sitefinityProfile.phone, (user as any).rawSFData.sitefinityProfile.country).isValid ? (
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
                                        {formatPhoneForDisplay((user as any).rawSFData.sitefinityProfile.phone, (user as any).rawSFData.sitefinityProfile.country).countryCode || 'Unknown'}
                                      </Badge>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="text-gray-500 italic">Not provided</p>
                                )}
                              </div>
                              
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600">Country</p>
                                <div className="flex items-center space-x-2">
                                  <MapPin className="h-4 w-4 text-blue-500" />
                                  <span className="font-medium uppercase">{(user as any).rawSFData.sitefinityProfile.country || 'Not provided'}</span>
                                </div>
                              </div>
                              
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600">Preferred Language</p>
                                <p className="font-medium uppercase">{(user as any).rawSFData.sitefinityProfile.preferred_language || 'Not provided'}</p>
                              </div>
                              
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600">Interests</p>
                                <div className="space-y-1">
                                  {/* Handle both Enhanced V2 (string) and legacy (array) interests */}
                                  {(user as any)?.preferences?.interests ? (
                                    <div className="flex flex-wrap gap-1">
                                      {(() => {
                                        const interests = (user as any).preferences.interests;
                                        const interestList = typeof interests === 'string' 
                                          ? interests.split(',').map((i: string) => i.trim())
                                          : Array.isArray(interests) ? interests : [];
                                        
                                        return interestList.map((interest: string, index: number) => (
                                          <Badge key={index} variant="secondary" className="bg-purple-100 text-purple-800 text-xs">
                                            {interest === 'ManInterest' ? "Men's Interest" : 
                                             interest === 'WomanInterest' ? "Women's Interest" : 
                                             interest === 'ttWomanInterest' ? "Women's Interest" : 
                                             interest === 'ttManInterest' ? "Men's Interest" : interest}
                                          </Badge>
                                        ));
                                      })()
                                      }
                                    </div>
                                  ) : (
                                    <p className="font-medium text-gray-500 italic">
                                      {(user as any)?.rawSFData?.sitefinityProfile?.interest || 
                                       (user as any)?.metadata?.rawSFData?.sitefinityProfile?.interest || 'Not provided'}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Detailed Consent Table */}
                        <div className="space-y-4">
                          <h5 className="font-medium text-gray-800">Consent Management</h5>
                          
                          {/* Always show detailed consent table - generate from legacy data */}
                          {(() => {
                            // Generate detailed consent structure from legacy consent data
                            const legacyConsents = (user as any)?.consents || {};
                            const rawSFConsents = (user as any)?.rawSFData?.sitefinityProfile || {};
                            const detailedConsents = [];
                            
                            // Always show basic consent types, even if no data
                            // Channel Email - check both consents and rawSFData
                            const emailConsent = legacyConsents.consent_email !== null && legacyConsents.consent_email !== undefined
                              ? legacyConsents.consent_email 
                              : rawSFConsents.consent_email !== null && rawSFConsents.consent_email !== undefined
                                ? rawSFConsents.consent_email
                                : false;
                            
                            detailedConsents.push({
                              type: "Channel Email",
                              legalBasis: "acceptance of Terms&Conditions", 
                              status: Boolean(emailConsent),
                              sources: ["loyalty_signup_form"],
                              metadata: {
                                activeCampaign: "ActiveCampaign",
                                oldSitefinity: "Old_sitefinity"
                              }
                            });
                            
                            // Channel SMS - check both sources
                            const smsConsent = legacyConsents.consent_sms !== null && legacyConsents.consent_sms !== undefined
                              ? legacyConsents.consent_sms 
                              : rawSFConsents.consent_sms !== null && rawSFConsents.consent_sms !== undefined
                                ? rawSFConsents.consent_sms
                                : false;
                                
                            detailedConsents.push({
                              type: "Channel SMS",
                              legalBasis: "acceptance of Terms&Conditions",
                              status: Boolean(smsConsent), 
                              sources: ["loyalty_signup_form"],
                              metadata: {
                                activeCampaign: "ActiveCampaign",
                                oldSitefinity: "Old_sitefinity",
                                facebookAPI: "Facebook API"
                              }
                            });
                            
                            // Membership Loyalty - check both sources
                            const loyaltyConsent = legacyConsents.consent !== null && legacyConsents.consent !== undefined
                              ? legacyConsents.consent 
                              : rawSFConsents.consent !== null && rawSFConsents.consent !== undefined
                                ? rawSFConsents.consent
                                : false;
                                
                            detailedConsents.push({
                              type: "Membership Loyalty",
                              legalBasis: "acceptance of Terms&Conditions",
                              status: Boolean(loyaltyConsent),
                              sources: ["loyalty_signup_form"],
                              metadata: {
                                activeCampaign: "Loyalty Program", 
                                oldSitefinity: "Old_sitefinity"
                              }
                            });
                            
                            // Tracking - check both sources for delete request
                            const deleteRequest = legacyConsents.request_delete !== null && legacyConsents.request_delete !== undefined
                              ? legacyConsents.request_delete 
                              : rawSFConsents.request_delete !== null && rawSFConsents.request_delete !== undefined
                                ? rawSFConsents.request_delete
                                : false;
                                
                            detailedConsents.push({
                              type: "Tracking",
                              legalBasis: deleteRequest ? "un-subscribe" : "acceptance of Terms&Conditions",
                              status: !Boolean(deleteRequest),
                              sources: ["loyalty_signup_form"],
                              metadata: {
                                activeCampaign: "Tracking System"
                              }
                            });
                            
                            return (
                              <div className="overflow-x-auto">
                                <table className="w-full border border-gray-200 rounded-lg text-sm" data-testid="consent-table">
                                  <thead className="bg-gray-50">
                                    <tr>
                                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">Type</th>
                                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">Legal Basis</th>
                                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">Status</th>
                                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">Sources / Allowed Values</th>
                                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">ActiveCampaign</th>
                                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">Old_Sitefinity</th>
                                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">Facebook API</th>
                                    </tr>
                                  </thead>
                                  <tbody className="bg-white divide-y divide-gray-200">
                                    {detailedConsents.length > 0 ? detailedConsents.map((consent: any, index: number) => (
                                      <tr key={index} className={index % 2 === 0 ? "bg-white" : "bg-gray-50"} data-testid={`consent-row-${index}`}>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm text-gray-900 border-r">
                                          {consent.type}
                                        </td>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm text-gray-900 border-r">
                                          {consent.legalBasis}
                                        </td>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm border-r" data-testid={`consent-status-${index}`}>
                                          <div className="flex items-center space-x-2">
                                            {consent.status ? (
                                              <CheckCircle className="h-4 w-4 text-green-500" />
                                            ) : (
                                              <XCircle className="h-4 w-4 text-red-500" />
                                            )}
                                            <Badge 
                                              variant="outline" 
                                              className={`text-xs ${consent.status ? 'bg-green-100 text-green-800 border-green-200' : 'bg-red-100 text-red-800 border-red-200'}`}
                                            >
                                              {consent.status ? 'TRUE' : 'FALSE'}
                                            </Badge>
                                          </div>
                                        </td>
                                        <td className="px-3 py-2 text-sm text-gray-900 border-r">
                                          {consent.sources && consent.sources.length > 0 
                                            ? consent.sources.join(', ') 
                                            : '-'
                                          }
                                        </td>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm text-gray-900 border-r">
                                          {consent.metadata?.activeCampaign || '-'}
                                        </td>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm text-gray-900 border-r">
                                          {consent.metadata?.oldSitefinity || '-'}
                                        </td>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm text-gray-900">
                                          {consent.metadata?.facebookAPI || '-'}
                                        </td>
                                      </tr>
                                    )) : (
                                      <tr>
                                        <td colSpan={7} className="px-3 py-4 text-center text-sm text-gray-500">
                                          No consent data available
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Profile Activity */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-sm text-gray-600">Posts Count</p>
                            <p className="font-medium">{(user as any).rawSFData.sitefinityProfile.posts_count || 0}</p>
                          </div>
                          
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-sm text-gray-600">Profile Public</p>
                            <div className="flex items-center space-x-2">
                              {(user as any).rawSFData.sitefinityProfile.is_profile_public ? (
                                <CheckCircle className="h-4 w-4 text-green-500" />
                              ) : (
                                <XCircle className="h-4 w-4 text-red-500" />
                              )}
                              <span className="text-sm">
                                {(user as any).rawSFData.sitefinityProfile.is_profile_public ? 'Public' : 'Private'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Special Fields */}
                        {((user as any).rawSFData.sitefinityProfile.request_delete || (user as any).rawSFData.sitefinityProfile.preferences || (user as any).rawSFData.sitefinityProfile.ProfileEditLogs || (user as any).rawSFData.sitefinityProfile.Interests) && (
                          <div className="space-y-4">
                            <h5 className="font-medium text-gray-800">Additional Information</h5>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {(user as any).rawSFData.sitefinityProfile.request_delete && (
                                <div className="p-3 bg-red-50 rounded-lg">
                                  <p className="text-sm text-gray-600">Delete Request</p>
                                  <p className="font-medium text-red-600">{(user as any).rawSFData.sitefinityProfile.request_delete}</p>
                                </div>
                              )}
                              
                              {(user as any).rawSFData.sitefinityProfile.preferences && (
                                <div className="p-3 bg-gray-50 rounded-lg">
                                  <p className="text-sm text-gray-600">Preferences</p>
                                  <p className="font-medium">{(user as any).rawSFData.sitefinityProfile.preferences}</p>
                                </div>
                              )}
                              
                              {(user as any).rawSFData.sitefinityProfile.ProfileEditLogs && (
                                <div className="p-3 bg-gray-50 rounded-lg">
                                  <p className="text-sm text-gray-600">Profile Edit Logs</p>
                                  <p className="font-medium">{(user as any).rawSFData.sitefinityProfile.ProfileEditLogs}</p>
                                </div>
                              )}
                              
                              {(user as any).rawSFData.sitefinityProfile.Interests && (
                                <div className="p-3 bg-gray-50 rounded-lg">
                                  <p className="text-sm text-gray-600">Interests</p>
                                  <p className="font-medium">{(user as any).rawSFData.sitefinityProfile.Interests}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Fallback when no SF data */}
                    {!(user as any)?.rawSFData?.sitefinityProfile && (
                      <div className="p-4 bg-red-50 rounded-lg">
                        <h5 className="font-medium text-red-800 mb-2">No SF Sitefinity Profile Data Found</h5>
                        <p className="text-sm text-red-600">
                          The rawSFData.sitefinityProfile is missing or empty for this user.
                        </p>
                        {(user as any)?.rawSFData ? (
                          <p className="text-xs text-red-500 mt-2">
                            rawSFData exists but sitefinityProfile is: {typeof (user as any).rawSFData.sitefinityProfile}
                          </p>
                        ) : (
                          <p className="text-xs text-red-500 mt-2">
                            rawSFData is completely missing from this user object.
                          </p>
                        )}
                      </div>
                    )}



                    {/* Data Source & Sync Information */}
                    {(user as any)?.metadata && (
                      <div className="space-y-4 border-t pt-6">
                        <h4 className="font-semibold text-gray-900 flex items-center">
                          <Info className="h-4 w-4 mr-2" />
                          Data Source & Quality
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
                            <h5 className="font-medium text-purple-900 mb-2">Sync Information</h5>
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
