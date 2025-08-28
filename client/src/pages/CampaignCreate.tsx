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
import { 
  ArrowLeft,
  Mail,
  Users,
  FileText,
  Calendar,
  Settings,
  Send,
  Eye,
  AlertCircle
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
  const [step, setStep] = useState(1);
  const [previewData, setPreviewData] = useState<any>(null);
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

  const materializeMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      const response = await fetch(`/api/campaigns/${campaignId}/materialize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to preview recipients");
      }
      return response.json();
    },
    onSuccess: (result) => {
      setPreviewData(result.data);
      setStep(3);
    },
    onError: (error: Error) => {
      toast({ title: "Failed to preview recipients", description: error.message, variant: "destructive" });
    }
  });

  const onSubmit = async (data: CampaignCreateForm) => {
    if (step === 1) {
      // Validate required fields for step 1
      if (!data.name || !data.segment_id || !data.sendgrid_template_id) {
        return;
      }
      setStep(2);
    } else if (step === 2) {
      // Validate advanced settings - require from_email and from_name
      if (!data.from_email || !data.from_name) {
        toast({ 
          title: "Required fields missing", 
          description: "Please provide both sender email and sender name.", 
          variant: "destructive" 
        });
        return;
      }
      
      // Create the campaign
      const result = await createMutation.mutateAsync(data);
      
      // Then materialize recipients for preview
      materializeMutation.mutate(result.data._id);
    }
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

      {/* Progress Steps */}
      <div className="flex items-center justify-center mb-8">
        <div className="flex items-center space-x-4">
          {[
            { number: 1, label: "Campaign Details", icon: FileText },
            { number: 2, label: "Advanced Settings", icon: Settings },
            { number: 3, label: "Preview & Send", icon: Send }
          ].map((stepItem, index) => {
            const Icon = stepItem.icon;
            const isActive = step === stepItem.number;
            const isCompleted = step > stepItem.number;
            
            return (
              <div key={stepItem.number} className="flex items-center">
                <div className={`
                  flex items-center justify-center w-10 h-10 rounded-full border-2 
                  ${isActive ? 'border-blue-500 bg-blue-500 text-white' : 
                    isCompleted ? 'border-green-500 bg-green-500 text-white' : 
                    'border-gray-300 text-gray-500'}
                `}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className={`ml-2 ${isActive ? 'text-blue-600 font-medium' : 'text-gray-500'}`}>
                  {stepItem.label}
                </div>
                {index < 2 && (
                  <div className={`w-12 h-px mx-4 ${step > stepItem.number ? 'bg-green-500' : 'bg-gray-300'}`} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          
          {/* Step 1: Campaign Details */}
          {step === 1 && (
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

                <div className="flex justify-end">
                  <Button 
                    type="submit" 
                    disabled={!form.watch("name") || !form.watch("segment_id") || !form.watch("sendgrid_template_id")}
                    data-testid="button-next-step1"
                  >
                    Next: Advanced Settings
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Step 2: Advanced Settings */}
          {step === 2 && (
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

                <div className="flex justify-between">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setStep(1)}
                    data-testid="button-back-step2"
                  >
                    Back
                  </Button>
                  <Button 
                    type="submit" 
                    disabled={createMutation.isPending || !form.watch("from_email") || !form.watch("from_name")}
                    data-testid="button-create-campaign"
                  >
                    {createMutation.isPending ? "Creating..." : "Next: Preview & Send"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Step 3: Preview & Send */}
          {step === 3 && previewData && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Eye className="h-5 w-5" />
                  Preview & Send
                </CardTitle>
                <CardDescription>
                  Review your campaign and recipient list before sending
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card className="p-4">
                    <div className="text-2xl font-bold text-blue-600">{previewData.count}</div>
                    <div className="text-sm text-gray-600">Total Recipients</div>
                  </Card>
                  <Card className="p-4">
                    <div className="text-2xl font-bold text-green-600">{form.watch("name")}</div>
                    <div className="text-sm text-gray-600">Campaign Name</div>
                  </Card>
                  <Card className="p-4">
                    <div className="text-2xl font-bold text-purple-600">
                      {selectedTemplate?.name}
                    </div>
                    <div className="text-sm text-gray-600">Template</div>
                  </Card>
                </div>

                <div>
                  <Label className="text-base font-semibold">Sample Recipients</Label>
                  <div className="mt-2 space-y-2 max-h-60 overflow-y-auto">
                    {previewData.sample.slice(0, 10).map((recipient: any, index: number) => (
                      <div key={index} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                        <span className="font-medium">{recipient.email}</span>
                        <span className="text-sm text-gray-600">
                          {recipient.personalization.firstName} {recipient.personalization.lastName}
                        </span>
                      </div>
                    ))}
                  </div>
                  {previewData.sample.length > 10 && (
                    <p className="text-sm text-gray-600 mt-2">
                      ...and {previewData.count - 10} more recipients
                    </p>
                  )}
                </div>

                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-yellow-600 mt-0.5" />
                    <div>
                      <h4 className="font-medium text-yellow-800">Ready to Send</h4>
                      <p className="text-sm text-yellow-700 mt-1">
                        Your campaign has been created and recipients have been prepared. 
                        You can now queue it for sending or schedule it for later.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex justify-between">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setLocation("/campaigns")}
                    data-testid="button-back-to-campaigns"
                  >
                    Back to Campaigns
                  </Button>
                  <div className="space-x-2">
                    <Button 
                      type="button" 
                      variant="outline"
                      onClick={() => setLocation("/campaigns")}
                      data-testid="button-save-draft"
                    >
                      Save as Draft
                    </Button>
                    <Button 
                      type="button"
                      onClick={() => setLocation("/campaigns")}
                      data-testid="button-queue-send"
                    >
                      <Send className="h-4 w-4 mr-2" />
                      Queue for Sending
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </form>
      </Form>
    </div>
  );
}