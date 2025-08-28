import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { 
  ArrowLeft,
  Mail,
  Users,
  FileText,
  Settings,
  Calendar,
  Clock
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const campaignCreateSchema = z.object({
  name: z.string().min(1, "Campaign name is required"),
  segment_id: z.string().min(1, "Please select a segment"),
  sendgrid_template_id: z.string().min(1, "Please select a template"),
  from_email: z.string().email("Invalid email address").min(1, "Sender email is required"),
  from_name: z.string().min(1, "Sender name is required"),
  subject_override: z.string().optional(),
  category: z.string().optional(),
  asm_group_id: z.number().optional(),
  ip_pool: z.string().optional(),
  send_at: z.number().optional(),
  schedule_enabled: z.boolean().optional(),
  schedule_date: z.string().optional(),
  schedule_time: z.string().optional(),
}).refine(data => {
  if (data.schedule_enabled && (!data.schedule_date || !data.schedule_time)) {
    return false;
  }
  return true;
}, {
  message: "Date and time are required when scheduling is enabled",
  path: ["schedule_date"],
});

type CampaignCreateForm = z.infer<typeof campaignCreateSchema>;

interface SendGridTemplate {
  id: string;
  name: string;
  generation: string;
  updated_at: string;
  versions: Array<{
    id: string;
    name: string;
    active: number;
    updated_at: string;
    subject: string;
  }>;
}

interface Segment {
  _id: string;
  name: string;
  description: string;
  userCount: number;
}

export default function CampaignCreate() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const form = useForm<CampaignCreateForm>({
    resolver: zodResolver(campaignCreateSchema),
    defaultValues: {
      name: "",
      segment_id: "",
      sendgrid_template_id: "",
      from_email: "",
      from_name: "",
      subject_override: "",
      category: "",
      schedule_enabled: false,
      schedule_date: "",
      schedule_time: "",
    }
  });

  const { data: templates, isLoading: templatesLoading } = useQuery({
    queryKey: ["/api/sendgrid/templates"],
    enabled: true,
  });

  const { data: segments, isLoading: segmentsLoading } = useQuery({
    queryKey: ["/api/segments"],
    enabled: true,
  });

  const createMutation = useMutation({
    mutationFn: async (data: CampaignCreateForm) => {
      const response = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to create campaign");
      }
      return response.json();
    },
    onSuccess: (result) => {
      toast({ title: "Campaign created successfully" });
      setLocation(`/campaigns/${result.data._id}`);
    },
    onError: (error: Error) => {
      toast({ title: "Failed to create campaign", description: error.message, variant: "destructive" });
    }
  });



  const onSubmit = async (data: CampaignCreateForm) => {
    // Process scheduling data
    let processedData = { ...data };
    
    if (data.schedule_enabled && data.schedule_date && data.schedule_time) {
      // Combine date and time to create a Unix timestamp
      const scheduledDateTime = new Date(`${data.schedule_date}T${data.schedule_time}:00`);
      processedData.send_at = scheduledDateTime.getTime();
    }
    
    // Remove UI-only fields before sending to API
    delete processedData.schedule_enabled;
    delete processedData.schedule_date;
    delete processedData.schedule_time;
    
    createMutation.mutate(processedData);
  };

  const templateOptions = (templates as any)?.data || [];
  const segmentOptions = (segments as any)?.data || [];

  const selectedSegment = segmentOptions.find((s: Segment) => s._id === form.watch("segment_id"));
  const selectedTemplate = templateOptions.find((t: SendGridTemplate) => t.id === form.watch("sendgrid_template_id"));

  if (templatesLoading || segmentsLoading) {
    return (
      <div className="container mx-auto p-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/3 mb-6"></div>
          <div className="h-96 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 max-w-4xl">
      <div className="flex items-center gap-4 mb-6">
        <Button 
          variant="ghost" 
          size="sm" 
          onClick={() => setLocation("/campaigns")}
          data-testid="button-back"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold">Create Campaign</h1>
          <p className="text-gray-600">Set up a new email campaign</p>
        </div>
      </div>



      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          
          {/* Campaign Details */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Campaign Details
              </CardTitle>
              <CardDescription>
                Choose your campaign name, target segment, and email template
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Campaign Name</FormLabel>
                      <FormControl>
                        <Input 
                          placeholder="e.g., Summer Sale 2024" 
                          {...field} 
                          data-testid="input-campaign-name"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="segment_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Target Segment</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger data-testid="select-segment">
                            <SelectValue placeholder="Select a segment" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {segmentOptions.map((segment: Segment) => (
                            <SelectItem key={segment._id} value={segment._id}>
                              {segment.name} ({segment.userCount} users)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                      {selectedSegment && (
                        <p className="text-sm text-gray-600 mt-1">
                          <Users className="h-4 w-4 inline mr-1" />
                          {selectedSegment.userCount} users • {selectedSegment.description}
                        </p>
                      )}
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="sendgrid_template_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email Template</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger data-testid="select-template">
                            <SelectValue placeholder="Select a template" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {templateOptions.map((template: SendGridTemplate) => (
                            <SelectItem key={template.id} value={template.id}>
                              {template.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                      {selectedTemplate && (
                        <p className="text-sm text-gray-600 mt-1">
                          <Mail className="h-4 w-4 inline mr-1" />
                          {selectedTemplate.versions.length} version(s) • Updated {new Date(selectedTemplate.updated_at).toLocaleDateString()}
                        </p>
                      )}
                    </FormItem>
                  )}
                />

            </CardContent>
          </Card>

          {/* Advanced Settings */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Advanced Settings
              </CardTitle>
              <CardDescription>
                Customize sender details, subject line, and delivery options
                <br />
                <span className="text-red-600 text-sm">* Sender email and name are required</span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <FormField
                    control={form.control}
                    name="from_email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-1">
                          From Email
                          <span className="text-red-500">*</span>
                        </FormLabel>
                        <FormControl>
                          <Input 
                            type="email" 
                            placeholder="e.g., marketing@company.com" 
                            {...field} 
                            data-testid="input-from-email"
                          />
                        </FormControl>
                        <FormDescription>
                          The email address that will appear as the sender
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="from_name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-1">
                          From Name
                          <span className="text-red-500">*</span>
                        </FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="e.g., Marketing Team" 
                            {...field}
                            data-testid="input-from-name"
                          />
                        </FormControl>
                        <FormDescription>
                          The friendly name that will appear as the sender
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="subject_override"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Subject Line Override</FormLabel>
                      <FormControl>
                        <Input 
                          placeholder="Leave empty to use template subject" 
                          {...field}
                          data-testid="input-subject-override"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="category"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Category</FormLabel>
                      <FormControl>
                        <Input 
                          placeholder="e.g., promotional, transactional" 
                          {...field}
                          data-testid="input-category"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

            </CardContent>
          </Card>

          {/* Scheduling */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Scheduling
              </CardTitle>
              <CardDescription>
                Schedule your campaign for later or send immediately
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <FormField
                control={form.control}
                name="schedule_enabled"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center space-x-2">
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          data-testid="switch-schedule-enabled"
                        />
                      </FormControl>
                      <FormLabel className="text-base font-medium">
                        Schedule campaign for later
                      </FormLabel>
                    </div>
                    <FormDescription>
                      {field.value ? "Campaign will be scheduled and sent automatically at the specified time" : "Campaign will be queued for immediate sending when launched"}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {form.watch("schedule_enabled") && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <FormField
                    control={form.control}
                    name="schedule_date"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2">
                          <Calendar className="h-4 w-4" />
                          Date
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            {...field}
                            min={new Date().toISOString().split('T')[0]}
                            data-testid="input-schedule-date"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="schedule_time"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2">
                          <Clock className="h-4 w-4" />
                          Time
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="time"
                            {...field}
                            data-testid="input-schedule-time"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              )}

              <div className="flex justify-between">
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => setLocation("/campaigns")}
                  data-testid="button-back-to-campaigns"
                >
                  Cancel
                </Button>
                <Button 
                  type="submit" 
                  disabled={createMutation.isPending}
                  data-testid="button-create-campaign"
                >
                  {createMutation.isPending ? "Creating..." : "Create Campaign"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      </Form>
    </div>
  );
}