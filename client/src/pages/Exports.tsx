import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, Database, Users, Layers, Calendar } from "lucide-react";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { exportUsers, exportSegment } from "@/lib/api";
import type { Segment } from "@shared/schema";

export default function Exports() {
  const [exportFormat, setExportFormat] = useState<"json" | "csv">("csv");
  const [isExporting, setIsExporting] = useState<string | null>(null);
  const { toast } = useToast();

  const { data: segmentsResponse, isLoading } = useQuery({
    queryKey: ["/api/segments"],
  });

  const segments: Segment[] = segmentsResponse?.data || [];

  const handleExportUsers = async () => {
    setIsExporting("users");
    try {
      const response = await exportUsers(exportFormat);
      if (response.success) {
        toast({
          title: "Export Complete",
          description: "Users data has been downloaded successfully",
        });
      } else {
        toast({
          title: "Export Failed",
          description: response.error || "Failed to export users",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Export Failed",
        description: "An error occurred while exporting users",
        variant: "destructive",
      });
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportSegment = async (segment: Segment) => {
    setIsExporting(segment._id!);
    try {
      const response = await exportSegment(segment._id!, exportFormat);
      if (response.success) {
        toast({
          title: "Export Complete",
          description: `${segment.name} data has been downloaded successfully`,
        });
      } else {
        toast({
          title: "Export Failed",
          description: response.error || "Failed to export segment",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Export Failed",
        description: "An error occurred while exporting the segment",
        variant: "destructive",
      });
    } finally {
      setIsExporting(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <Header 
        title="Exports" 
        description="Export your customer data and segments in various formats" 
      />

      <main className="p-6">
        {/* Export Settings */}
        <Card className="material-shadow-1 border border-gray-200 mb-6">
          <CardHeader>
            <CardTitle className="flex items-center">
              <FileText className="h-5 w-5 mr-2" />
              Export Settings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center space-x-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Export Format
                </label>
                <Select value={exportFormat} onValueChange={(value: "json" | "csv") => setExportFormat(value)}>
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="csv">CSV</SelectItem>
                    <SelectItem value="json">JSON</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="text-sm text-gray-600">
                <p><strong>CSV:</strong> Compatible with Excel and Google Sheets</p>
                <p><strong>JSON:</strong> Machine-readable format for developers</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Quick Exports */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          {/* All Users Export */}
          <Card className="material-shadow-1 border border-gray-200">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Database className="h-5 w-5 mr-2" />
                All Users
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <p className="text-sm text-gray-600">
                  Export all user profiles including personal information, preferences, and metadata.
                </p>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    <span className="text-sm text-gray-600">Total Records</span>
                  </div>
                  <Badge variant="outline">All users</Badge>
                </div>
                <Button 
                  onClick={handleExportUsers}
                  disabled={isExporting === "users"}
                  className="w-full"
                >
                  <Download className="h-4 w-4 mr-2" />
                  {isExporting === "users" ? "Exporting..." : `Export as ${exportFormat.toUpperCase()}`}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Export History */}
          <Card className="material-shadow-1 border border-gray-200">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Calendar className="h-5 w-5 mr-2" />
                Export History
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <p className="text-sm text-gray-600">Recent export activities</p>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span>All Users (CSV)</span>
                    <span className="text-gray-500">2 hours ago</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span>VIP Customers (JSON)</span>
                    <span className="text-gray-500">1 day ago</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span>Cart Abandoners (CSV)</span>
                    <span className="text-gray-500">3 days ago</span>
                  </div>
                </div>
                <Button variant="outline" size="sm" className="w-full">
                  View All History
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Segment Exports */}
        <div>
          <h3 className="text-lg font-medium text-gray-900 mb-4 flex items-center">
            <Layers className="h-5 w-5 mr-2" />
            Export Segments
          </h3>
          
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(6)].map((_, i) => (
                <Skeleton key={i} className="h-48" />
              ))}
            </div>
          ) : segments.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <Layers className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No segments available</h3>
                <p className="text-gray-500">
                  Create segments first to export specific user groups
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {segments.map((segment) => (
                <Card key={segment._id} className="material-shadow-1">
                  <CardHeader>
                    <CardTitle className="text-lg truncate">{segment.name}</CardTitle>
                    {segment.description && (
                      <p className="text-sm text-gray-600 line-clamp-2">{segment.description}</p>
                    )}
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <Users className="h-4 w-4 text-blue-600" />
                          <span className="text-sm text-gray-600">Users</span>
                        </div>
                        <Badge variant="outline">{segment.userCount}</Badge>
                      </div>
                      
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <Calendar className="h-4 w-4 text-green-600" />
                          <span className="text-sm text-gray-600">Last Updated</span>
                        </div>
                        <span className="text-sm">
                          {segment.lastCalculated 
                            ? new Date(segment.lastCalculated).toLocaleDateString()
                            : 'Never'
                          }
                        </span>
                      </div>

                      <Button 
                        onClick={() => handleExportSegment(segment)}
                        disabled={isExporting === segment._id || segment.userCount === 0}
                        className="w-full"
                        variant={segment.userCount === 0 ? "outline" : "default"}
                      >
                        <Download className="h-4 w-4 mr-2" />
                        {isExporting === segment._id 
                          ? "Exporting..." 
                          : segment.userCount === 0
                          ? "No Users to Export"
                          : `Export as ${exportFormat.toUpperCase()}`
                        }
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Export Guidelines */}
        <Card className="material-shadow-1 border border-gray-200 mt-8">
          <CardHeader>
            <CardTitle>Export Guidelines</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h4 className="font-medium text-gray-900 mb-2">Data Privacy</h4>
                <ul className="text-sm text-gray-600 space-y-1">
                  <li>• All exports comply with GDPR and privacy regulations</li>
                  <li>• Sensitive data is automatically masked in exports</li>
                  <li>• Export activities are logged for compliance</li>
                </ul>
              </div>
              <div>
                <h4 className="font-medium text-gray-900 mb-2">File Formats</h4>
                <ul className="text-sm text-gray-600 space-y-1">
                  <li>• CSV files include headers and are UTF-8 encoded</li>
                  <li>• JSON files are formatted and include schema information</li>
                  <li>• Large exports are automatically compressed</li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
