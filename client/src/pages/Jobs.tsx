import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import ExportJobsTab from "@/components/jobs/ExportJobsTab";
import CsvExportJobsTab from "@/components/jobs/CsvExportJobsTab";
import SystemJobsTab from "@/components/jobs/SystemJobsTab";
import { FileDown, Cog, Mail, Send, FileText } from "lucide-react";

export default function Jobs() {
  const [activeTab, setActiveTab] = useState("csv");

  return (
    <div className="px-4 sm:px-6 py-4 sm:py-6">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">Jobs Dashboard</h1>
        <p className="text-sm sm:text-base text-muted-foreground">
          Monitor and manage all system jobs, exports, and campaigns
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0 mb-6">
        <TabsList className="inline-flex w-auto min-w-full sm:grid sm:w-full sm:grid-cols-5">
          <TabsTrigger value="csv" className="flex items-center gap-2" data-testid="tab-csv-jobs">
            <FileText className="h-4 w-4" />
            CSV Exports
          </TabsTrigger>
          <TabsTrigger value="export" className="flex items-center gap-2" data-testid="tab-export-jobs">
            <FileDown className="h-4 w-4" />
            ActiveCampaign
          </TabsTrigger>
          <TabsTrigger value="sending" className="flex items-center gap-2" data-testid="tab-sending-jobs">
            <Send className="h-4 w-4" />
            Sending Jobs
          </TabsTrigger>
          <TabsTrigger value="campaigns" className="flex items-center gap-2" data-testid="tab-campaign-jobs">
            <Mail className="h-4 w-4" />
            Campaign Jobs
          </TabsTrigger>
          <TabsTrigger value="system" className="flex items-center gap-2" data-testid="tab-system-jobs">
            <Cog className="h-4 w-4" />
            System Jobs
          </TabsTrigger>
        </TabsList>
        </div>

        <TabsContent value="csv">
          <CsvExportJobsTab />
        </TabsContent>

        <TabsContent value="export">
          <ExportJobsTab />
        </TabsContent>

        <TabsContent value="sending">
          <Card className="p-8 text-center">
            <Mail className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-semibold mb-2">Sending Jobs</h3>
            <p className="text-muted-foreground">
              Email sending job monitoring coming soon
            </p>
          </Card>
        </TabsContent>

        <TabsContent value="campaigns">
          <Card className="p-8 text-center">
            <Send className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-semibold mb-2">Campaign Jobs</h3>
            <p className="text-muted-foreground">
              Campaign execution job monitoring coming soon
            </p>
          </Card>
        </TabsContent>

        <TabsContent value="system">
          <SystemJobsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
