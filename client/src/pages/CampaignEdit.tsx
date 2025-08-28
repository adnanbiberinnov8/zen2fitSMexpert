import { useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Save, AlertCircle } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface Campaign {
  _id: string;
  name: string;
  slug: string;
  segment_id: string;
  sendgrid_template_id: string;
  from_email: string;
  from_name: string;
  subject_override?: string;
  status: "draft" | "queued" | "sending" | "paused" | "completed" | "failed";
}

interface Segment {
  _id: string;
  name: string;
  description: string;
}

const editCampaignSchema = z.object({
  name: z.string().min(1, "Campaign name is required"),
  segment_id: z.string().min(1, "Segment is required"),
  sendgrid_template_id: z.string().min(1, "Template ID is required"),
  from_email: z.string().email("Invalid email address"),
  from_name: z.string().min(1, "From name is required"),
  subject_override: z.string().optional(),
});

type EditCampaignData = z.infer<typeof editCampaignSchema>;

export default function CampaignEdit() {
  const params = useParams();
  const rawCampaignId = params?.id;
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // Validate campaign ID
  const isValidId = rawCampaignId && 
                   typeof rawCampaignId === 'string' && 
                   rawCampaignId !== '[object Object]' &&
                   rawCampaignId !== 'undefined' &&
                   rawCampaignId !== 'null' &&
                   rawCampaignId.length >= 5;

  const campaignId = isValidId ? rawCampaignId : null;

  const { data: campaign, isLoading: campaignLoading, error: campaignError } = useQuery({
    queryKey: [`/api/campaigns/${campaignId}`],
    enabled: !!campaignId,
  });

  const { data: segments, isLoading: segmentsLoading } = useQuery({
    queryKey: ["/api/segments"],
    enabled: true,
  });

  const form = useForm<EditCampaignData>({
    resolver: zodResolver(editCampaignSchema),
    defaultValues: {
      name: "",
      segment_id: "",
      sendgrid_template_id: "",
      from_email: "",
      from_name: "",
      subject_override: "",
    },
  });

  // Load campaign data into form when available
  useEffect(() => {
    if (campaign && (campaign as any).data) {
      const campaignData = (campaign as any).data as Campaign;
      form.reset({
        name: campaignData.name,
        segment_id: campaignData.segment_id,
        sendgrid_template_id: campaignData.sendgrid_template_id,
        from_email: campaignData.from_email,
        from_name: campaignData.from_name,
        subject_override: campaignData.subject_override || "",
      });
    }
  }, [campaign, form]);

  const updateMutation = useMutation({
    mutationFn: async (data: EditCampaignData) => {
      return apiRequest(`/api/campaigns/${campaignId}`, "PUT", data);
    },
    onSuccess: () => {
      toast({ title: "Campaign updated successfully" });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      setLocation(`/campaigns/${campaignId}`);
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update campaign", description: error.message, variant: "destructive" });
    }
  });

  const onSubmit = (data: EditCampaignData) => {
    updateMutation.mutate(data);
  };

  if (!isValidId) {
    return (
      <div className="container mx-auto p-6">
        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">Invalid Campaign ID</h3>
              <p className="text-gray-600 mb-4">
                The campaign ID in the URL is not valid: "{rawCampaignId || 'undefined'}"
              </p>
              <Link href="/campaigns">
                <Button>Back to Campaigns</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (campaignLoading || segmentsLoading) {
    return (
      <div className="container mx-auto p-6">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-gray-200 rounded w-1/3"></div>
          <div className="h-64 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  if (campaignError || !campaign) {
    return (
      <div className="container mx-auto p-6">
        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">Campaign Not Found</h3>
              <p className="text-gray-600 mb-4">The requested campaign could not be found.</p>
              <Link href="/campaigns">
                <Button>Back to Campaigns</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const campaignData = (campaign as any).data as Campaign;
  const segmentList = (segments as any)?.data || [];

  return (
    <div className="container mx-auto p-6 max-w-2xl">
      <div className="flex items-center gap-4 mb-6">
        <Link href={`/campaigns/${campaignId}`}>
          <Button variant="ghost" size="sm" data-testid="button-back">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-3xl font-bold">Edit Campaign</h1>
          <p className="text-gray-600">Update campaign settings</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Campaign Details</CardTitle>
          <CardDescription>
            Update the campaign information below. Changes will be saved immediately.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Campaign Name</FormLabel>
                    <FormControl>
                      <Input 
                        placeholder="Enter campaign name" 
                        {...field} 
                        data-testid="input-name"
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
                        {segmentList.map((segment: Segment) => (
                          <SelectItem key={segment._id} value={segment._id}>
                            {segment.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="sendgrid_template_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>SendGrid Template ID</FormLabel>
                    <FormControl>
                      <Input 
                        placeholder="d-xxxxxxxxxxxxxxxxxxxxxxxxxx" 
                        {...field} 
                        data-testid="input-template-id"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="from_email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>From Email</FormLabel>
                      <FormControl>
                        <Input 
                          placeholder="noreply@company.com" 
                          type="email"
                          {...field} 
                          data-testid="input-from-email"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="from_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>From Name</FormLabel>
                      <FormControl>
                        <Input 
                          placeholder="Marketing Team" 
                          {...field} 
                          data-testid="input-from-name"
                        />
                      </FormControl>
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
                    <FormLabel>Subject Override (Optional)</FormLabel>
                    <FormControl>
                      <Input 
                        placeholder="Override email subject line" 
                        {...field} 
                        data-testid="input-subject-override"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex gap-3">
                <Button 
                  type="submit" 
                  disabled={updateMutation.isPending}
                  data-testid="button-save"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {updateMutation.isPending ? "Saving..." : "Save Changes"}
                </Button>
                <Link href={`/campaigns/${campaignId}`}>
                  <Button variant="outline" data-testid="button-cancel">
                    Cancel
                  </Button>
                </Link>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}