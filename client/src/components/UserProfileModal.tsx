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
                          
                          {/* Check if detailed consents exist */}
                          {(user as any)?.consents?.detailed && (user as any).consents.detailed.length > 0 ? (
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
                                  {(user as any).consents.detailed.map((consent: any, index: number) => (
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
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            /* Fallback to legacy consent display if detailed consents don't exist */
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {/* Enhanced V2 Consents (Legacy fallback) */}
                              <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
                                <p className="text-sm text-gray-600 mb-2 font-semibold">Legacy Consent Structure</p>
                                <div className="space-y-2">
                                  <div className="flex items-center space-x-2">
                                    {(user as any)?.consents?.consent ? (
                                      <CheckCircle className="h-4 w-4 text-green-500" />
                                    ) : (
                                      <XCircle className="h-4 w-4 text-red-500" />
                                    )}
                                    <span className="text-sm font-medium">General Consent</span>
                                    <Badge variant="outline" className="text-xs">
                                      {(user as any)?.consents?.consent !== undefined ? String((user as any)?.consents?.consent) : 'null'}
                                    </Badge>
                                  </div>
                                  <div className="flex items-center space-x-2">
                                    {(user as any)?.consents?.consent_email ? (
                                      <CheckCircle className="h-4 w-4 text-green-500" />
                                    ) : (
                                      <XCircle className="h-4 w-4 text-red-500" />
                                    )}
                                    <span className="text-sm font-medium">Email Consent</span>
                                    <Badge variant="outline" className="text-xs">
                                      {(user as any)?.consents?.consent_email !== undefined ? String((user as any)?.consents?.consent_email) : 'null'}
                                    </Badge>
                                  </div>
                                  <div className="flex items-center space-x-2">
                                    {(user as any)?.consents?.consent_sms ? (
                                      <CheckCircle className="h-4 w-4 text-green-500" />
                                    ) : (
                                      <XCircle className="h-4 w-4 text-red-500" />
                                    )}
                                    <span className="text-sm font-medium">SMS Consent</span>
                                    <Badge variant="outline" className="text-xs">
                                      {(user as any)?.consents?.consent_sms !== undefined ? String((user as any)?.consents?.consent_sms) : 'null'}
                                    </Badge>
                                  </div>
                                  <div className="flex items-center space-x-2">
                                    {!(user as any)?.consents?.request_delete ? (
                                      <CheckCircle className="h-4 w-4 text-green-500" />
                                    ) : (
                                      <XCircle className="h-4 w-4 text-orange-500" />
                                    )}
                                    <span className="text-sm font-medium">Data Retention</span>
                                    <Badge variant="outline" className="text-xs">
                                      {(user as any)?.consents?.request_delete !== undefined ? (!(user as any)?.consents?.request_delete ? 'OK' : 'DELETE REQUESTED') : 'null'}
                                    </Badge>
                                  </div>
                                </div>
                              </div>

                              {/* Raw SF Data (Legacy) */}
                              <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm text-gray-600 mb-2 font-semibold">Raw SF Data (Legacy)</p>
                                <div className="space-y-2 text-xs">
                                  <div className="bg-white p-2 rounded border">
                                    <p className="font-mono text-xs text-gray-500 mb-1">General Consents:</p>
                                    <div className="space-y-1">
                                      <div className="flex items-center space-x-2">
                                        {(user as any)?.rawSFData?.sitefinityProfile?.consent ? (
                                          <CheckCircle className="h-3 w-3 text-green-500" />
                                        ) : (
                                          <XCircle className="h-3 w-3 text-red-500" />
                                        )}
                                        <span className="text-xs">consent: {String((user as any)?.rawSFData?.sitefinityProfile?.consent)}</span>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        {(user as any)?.rawSFData?.sitefinityProfile?.consent_email ? (
                                          <CheckCircle className="h-3 w-3 text-green-500" />
                                        ) : (
                                          <XCircle className="h-3 w-3 text-red-500" />
                                        )}
                                        <span className="text-xs">consent_email: {String((user as any)?.rawSFData?.sitefinityProfile?.consent_email)}</span>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        {(user as any)?.rawSFData?.sitefinityProfile?.consent_sms ? (
                                          <CheckCircle className="h-3 w-3 text-green-500" />
                                        ) : (
                                          <XCircle className="h-3 w-3 text-red-500" />
                                        )}
                                        <span className="text-xs">consent_sms: {String((user as any)?.rawSFData?.sitefinityProfile?.consent_sms)}</span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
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
