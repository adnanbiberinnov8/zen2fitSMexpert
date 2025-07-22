import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Mail, Plus, CheckCircle, XCircle, AlertCircle, Users, Send } from "lucide-react";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { fetchSendGridStatus, fetchSendGridLists, createSendGridList } from "@/lib/api";
import type { Segment } from "@shared/schema";

export default function SendGrid() {
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [listName, setListName] = useState("");
  const [selectedSegment, setSelectedSegment] = useState<string>("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: statusResponse, isLoading: statusLoading } = useQuery({
    queryKey: ["/api/sendgrid/status"],
    refetchInterval: 30000, // Check status every 30 seconds
  });

  const { data: listsResponse, isLoading: listsLoading } = useQuery({
    queryKey: ["/api/sendgrid/lists"],
    enabled: statusResponse?.success === true,
  });

  const { data: segmentsResponse } = useQuery({
    queryKey: ["/api/segments"],
  });

  const createListMutation = useMutation({
    mutationFn: ({ name, segmentId }: { name: string; segmentId?: string }) => 
      createSendGridList(name, segmentId),
    onSuccess: (response) => {
      if (response.success) {
        toast({
          title: "Contact List Created",
          description: `List "${listName}" has been created in SendGrid`,
        });
        setIsCreateDialogOpen(false);
        setListName("");
        setSelectedSegment("");
        queryClient.invalidateQueries({ queryKey: ["/api/sendgrid/lists"] });
      } else {
        toast({
          title: "Creation Failed",
          description: response.error || "Failed to create contact list",
          variant: "destructive",
        });
      }
    },
    onError: () => {
      toast({
        title: "Creation Failed",
        description: "An error occurred while creating the contact list",
        variant: "destructive",
      });
    },
  });

  const handleCreateList = () => {
    if (!listName.trim()) {
      toast({
        title: "Missing Name",
        description: "Please enter a name for the contact list",
        variant: "destructive",
      });
      return;
    }
    createListMutation.mutate({ 
      name: listName, 
      segmentId: selectedSegment || undefined 
    });
  };

  const status = statusResponse?.success;
  const lists = listsResponse?.lists || [];
  const segments: Segment[] = segmentsResponse?.data || [];

  // Connection status component
  const ConnectionStatus = () => {
    if (statusLoading) {
      return <Skeleton className="h-6 w-32" />;
    }

    if (status) {
      return (
        <div className="flex items-center space-x-2">
          <CheckCircle className="h-5 w-5 text-green-600" />
          <span className="text-green-600 font-medium">Connected</span>
        </div>
      );
    } else {
      return (
        <div className="flex items-center space-x-2">
          <XCircle className="h-5 w-5 text-red-600" />
          <span className="text-red-600 font-medium">Disconnected</span>
        </div>
      );
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <Header 
        title="SendGrid Integration" 
        description="Manage email marketing lists and campaigns" 
      />

      <main className="p-6">
        {/* Connection Status */}
        <Card className="material-shadow-1 border border-gray-200 mb-6">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center">
                <Mail className="h-5 w-5 mr-2" />
                SendGrid Connection
              </CardTitle>
              <ConnectionStatus />
            </div>
          </CardHeader>
          <CardContent>
            {statusLoading ? (
              <Skeleton className="h-16" />
            ) : status ? (
              <div className="space-y-3">
                <p className="text-green-600">
                  ✓ Successfully connected to SendGrid
                </p>
                <p className="text-sm text-gray-600">
                  Your SendGrid API key is configured and working properly. You can now create contact lists and send campaigns.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center space-x-2 text-red-600">
                  <AlertCircle className="h-4 w-4" />
                  <p>SendGrid connection failed</p>
                </div>
                <p className="text-sm text-gray-600">
                  Please check your SendGrid API key configuration in the environment variables.
                </p>
                <div className="bg-gray-50 p-4 rounded-lg">
                  <p className="text-sm font-medium text-gray-700 mb-2">Required Environment Variables:</p>
                  <ul className="text-sm text-gray-600 space-y-1">
                    <li>• <code>SENDGRID_API_KEY</code> - Your SendGrid API key</li>
                    <li>• <code>FROM_EMAIL</code> - Default sender email address</li>
                  </ul>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {status && (
          <>
            {/* Contact Lists */}
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-medium text-gray-900">Contact Lists</h3>
              <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="h-4 w-4 mr-2" />
                    Create List
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Create Contact List</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="listName">List Name</Label>
                      <Input
                        id="listName"
                        placeholder="Enter list name..."
                        value={listName}
                        onChange={(e) => setListName(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="segment">Source Segment (Optional)</Label>
                      <Select value={selectedSegment} onValueChange={setSelectedSegment}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a segment..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="">No segment (empty list)</SelectItem>
                          {segments.map((segment) => (
                            <SelectItem key={segment._id} value={segment._id!}>
                              {segment.name} ({segment.userCount} users)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex space-x-3">
                      <Button 
                        onClick={handleCreateList}
                        disabled={createListMutation.isPending}
                        className="flex-1"
                      >
                        {createListMutation.isPending ? "Creating..." : "Create List"}
                      </Button>
                      <Button 
                        variant="outline" 
                        onClick={() => setIsCreateDialogOpen(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>

            {listsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[...Array(6)].map((_, i) => (
                  <Skeleton key={i} className="h-48" />
                ))}
              </div>
            ) : lists.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center">
                  <Mail className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <h3 className="text-lg font-medium text-gray-900 mb-2">No contact lists</h3>
                  <p className="text-gray-500 mb-4">
                    Create your first contact list to start sending campaigns
                  </p>
                  <Button onClick={() => setIsCreateDialogOpen(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Create First List
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {lists.map((list: any) => (
                  <Card key={list.id} className="material-shadow-1">
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg truncate">{list.name}</CardTitle>
                        <Badge variant="default">Active</Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <Users className="h-4 w-4 text-blue-600" />
                            <span className="text-sm text-gray-600">Contacts</span>
                          </div>
                          <span className="font-medium">{list.contact_count || 0}</span>
                        </div>
                        
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <Mail className="h-4 w-4 text-green-600" />
                            <span className="text-sm text-gray-600">Created</span>
                          </div>
                          <span className="text-sm font-medium">
                            {new Date(list.created_at).toLocaleDateString()}
                          </span>
                        </div>

                        <div className="pt-4 border-t">
                          <Button variant="outline" size="sm" className="w-full">
                            <Send className="h-4 w-4 mr-2" />
                            Manage in SendGrid
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Quick Actions */}
            <Card className="material-shadow-1 border border-gray-200 mt-8">
              <CardHeader>
                <CardTitle>Quick Actions</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Button variant="outline" className="h-20 flex flex-col">
                    <Users className="h-6 w-6 mb-2" />
                    <span>Sync All Segments</span>
                  </Button>
                  <Button variant="outline" className="h-20 flex flex-col">
                    <Send className="h-6 w-6 mb-2" />
                    <span>Create Campaign</span>
                  </Button>
                  <Button variant="outline" className="h-20 flex flex-col">
                    <Mail className="h-6 w-6 mb-2" />
                    <span>View Analytics</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
