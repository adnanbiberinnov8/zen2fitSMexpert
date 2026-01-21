import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { 
  ArrowLeft,
  Mail,
  Users,
  FileText,
  Settings,
  Calendar,
  Clock,
  Variable,
  Loader2,
  AlertCircle,
  ChevronDown,
  X,
  Save,
  Check,
  Search
} from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const variableMappingSchema = z.object({
  variable: z.string(),
  fieldPaths: z.array(z.string()),
  fallback: z.string().optional(),
  separator: z.string().optional(),
});

const campaignEditSchema = z.object({
  name: z.string().min(1, "Campaign name is required"),
  folder: z.string().optional(),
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
  template_config: z.object({
    variableMappings: z.array(variableMappingSchema).optional(),
    defaultData: z.record(z.string()).optional(),
  }).optional(),
}).refine(data => {
  if (data.schedule_enabled && (!data.schedule_date || !data.schedule_time)) {
    return false;
  }
  return true;
}, {
  message: "Date and time are required when scheduling is enabled",
  path: ["schedule_date"],
});

type CampaignEditForm = z.infer<typeof campaignEditSchema>;

interface VariableMapping {
  variable: string;
  fieldPaths: string[];
  fallback: string;
  separator: string;
}

interface UserField {
  path: string;
  label: string;
  type: string;
  required?: boolean;
}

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

interface Campaign {
  _id: string;
  name: string;
  slug: string;
  segment_id: string;
  sendgrid_template_id: string;
  from_email: string;
  from_name: string;
  subject_override?: string;
  category?: string;
  send_at?: number;
  template_config?: {
    variableMappings?: VariableMapping[];
    defaultData?: Record<string, string>;
  };
  status: "draft" | "queued" | "sending" | "paused" | "completed" | "failed";
}

export default function CampaignEdit() {
  const params = useParams();
  const rawCampaignId = params?.id;
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [variableMappings, setVariableMappings] = useState<VariableMapping[]>([]);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [segmentOpen, setSegmentOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [segmentSearch, setSegmentSearch] = useState("");
  const [templateSearch, setTemplateSearch] = useState("");

  const isValidId = rawCampaignId && 
                   typeof rawCampaignId === 'string' && 
                   rawCampaignId !== '[object Object]' &&
                   rawCampaignId !== 'undefined' &&
                   rawCampaignId !== 'null' &&
                   rawCampaignId.length >= 5;

  const campaignId = isValidId ? rawCampaignId : null;

  const form = useForm<CampaignEditForm>({
    resolver: zodResolver(campaignEditSchema),
    defaultValues: {
      name: "",
      folder: "",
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

  const selectedTemplateId = form.watch("sendgrid_template_id");

  const { data: campaign, isLoading: campaignLoading, error: campaignError } = useQuery({
    queryKey: [`/api/campaigns/${campaignId}`],
    enabled: !!campaignId,
  });

  const { data: templates, isLoading: templatesLoading } = useQuery({
    queryKey: ["/api/sendgrid/templates"],
    enabled: true,
  });

  const { data: segments, isLoading: segmentsLoading } = useQuery({
    queryKey: ["/api/segments"],
    enabled: true,
  });

  const { data: userFields } = useQuery({
    queryKey: ["/api/user-fields"],
    enabled: true,
  });

  const { data: allCampaigns } = useQuery({
    queryKey: ["/api/campaigns"],
    queryFn: async () => {
      const res = await fetch("/api/campaigns?limit=1000");
      if (!res.ok) throw new Error("Failed to fetch campaigns");
      return res.json();
    },
    enabled: true,
  });

  const existingFolders = useMemo(() => {
    const campaigns = (allCampaigns as any)?.data || [];
    const folders = new Set<string>();
    campaigns.forEach((c: any) => {
      if (c.folder && c.folder.trim()) {
        folders.add(c.folder);
      }
    });
    return Array.from(folders).sort();
  }, [allCampaigns]);

  const { data: templateVariables, isLoading: variablesLoading } = useQuery({
    queryKey: ["/api/sendgrid/templates", selectedTemplateId, "variables"],
    queryFn: async () => {
      if (!selectedTemplateId) return null;
      const response = await fetch(`/api/sendgrid/templates/${selectedTemplateId}/variables`);
      if (!response.ok) throw new Error("Failed to fetch template variables");
      return response.json();
    },
    enabled: !!selectedTemplateId,
  });

  useEffect(() => {
    if (campaign && (campaign as any).data && !initialLoadDone) {
      const campaignData = (campaign as any).data as Campaign;
      
      let scheduleEnabled = false;
      let scheduleDate = "";
      let scheduleTime = "";
      
      if (campaignData.send_at) {
        scheduleEnabled = true;
        const date = new Date(campaignData.send_at);
        scheduleDate = date.toISOString().split('T')[0];
        scheduleTime = date.toTimeString().slice(0, 5);
      }
      
      form.reset({
        name: campaignData.name,
        folder: (campaignData as any).folder || "",
        segment_id: campaignData.segment_id,
        sendgrid_template_id: campaignData.sendgrid_template_id,
        from_email: campaignData.from_email,
        from_name: campaignData.from_name,
        subject_override: campaignData.subject_override || "",
        category: campaignData.category || "",
        schedule_enabled: scheduleEnabled,
        schedule_date: scheduleDate,
        schedule_time: scheduleTime,
      });
      
      if (campaignData.template_config?.variableMappings) {
        // Group mappings by variable (backend stores individual fieldPath, UI uses fieldPaths array)
        const groupedMappings: Record<string, VariableMapping> = {};
        for (const m of campaignData.template_config.variableMappings as any[]) {
          if (!groupedMappings[m.variable]) {
            groupedMappings[m.variable] = {
              variable: m.variable,
              fieldPaths: [],
              fallback: m.fallback || "",
              separator: m.separator || " ",
            };
          }
          if (m.fieldPath) {
            groupedMappings[m.variable].fieldPaths.push(m.fieldPath);
          }
        }
        setVariableMappings(Object.values(groupedMappings));
      }
      
      setInitialLoadDone(true);
    }
  }, [campaign, form, initialLoadDone]);

  useEffect(() => {
    if (templateVariables?.data?.variables && initialLoadDone) {
      const vars = templateVariables.data.variables as string[];
      const existingMappings = variableMappings;
      
      setVariableMappings(vars.map((v: string) => {
        const existing = existingMappings.find(m => m.variable === v);
        if (existing) {
          return existing;
        }
        return {
          variable: v,
          fieldPaths: [],
          fallback: "",
          separator: " ",
        };
      }));
    }
  }, [templateVariables, initialLoadDone]);

  const updateMutation = useMutation({
    mutationFn: async (data: CampaignEditForm) => {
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

  const updateMapping = (index: number, field: keyof VariableMapping, value: string | string[]) => {
    setVariableMappings(prev => prev.map((m, i) => 
      i === index ? { ...m, [field]: value } : m
    ));
  };

  const toggleFieldPath = (index: number, path: string) => {
    setVariableMappings(prev => prev.map((m, i) => {
      if (i !== index) return m;
      const currentPaths = m.fieldPaths || [];
      const isSelected = currentPaths.includes(path);
      return {
        ...m,
        fieldPaths: isSelected 
          ? currentPaths.filter(p => p !== path)
          : [...currentPaths, path]
      };
    }));
  };

  const onSubmit = async (data: CampaignEditForm) => {
    let processedData = { ...data };
    
    if (data.schedule_enabled && data.schedule_date && data.schedule_time) {
      const scheduledDateTime = new Date(`${data.schedule_date}T${data.schedule_time}:00`);
      processedData.send_at = scheduledDateTime.getTime();
    } else {
      processedData.send_at = undefined;
    }
    
    // Transform fieldPaths (array) to individual mappings with fieldPath (string) for backend
    const mappingsWithValues = variableMappings
      .filter(m => m.fieldPaths && m.fieldPaths.length > 0)
      .flatMap(m => m.fieldPaths.map(path => ({
        variable: m.variable,
        fieldPath: path,
        fallback: m.fallback || null,
      })));
    if (mappingsWithValues.length > 0) {
      (processedData as any).template_config = {
        variableMappings: mappingsWithValues,
      };
    }
    
    delete processedData.schedule_enabled;
    delete processedData.schedule_date;
    delete processedData.schedule_time;
    
    updateMutation.mutate(processedData);
  };

  const userFieldOptions = (userFields as any)?.data || [];
  const templateOptions = (templates as any)?.data || [];
  const segmentOptions = (segments as any)?.data || [];

  const selectedSegment = segmentOptions.find((s: Segment) => s._id === form.watch("segment_id"));
  const selectedTemplate = templateOptions.find((t: SendGridTemplate) => t.id === form.watch("sendgrid_template_id"));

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

  if (campaignLoading || templatesLoading || segmentsLoading) {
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
  const canEdit = campaignData.status === 'draft' || campaignData.status === 'paused';

  return (
    <div className="container mx-auto p-6 max-w-4xl">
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

      {!canEdit && (
        <Card className="mb-6 border-yellow-200 bg-yellow-50">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-yellow-800">
              <AlertCircle className="h-5 w-5" />
              <span>
                This campaign is currently <strong>{campaignData.status}</strong>. 
                Some settings may not be editable.
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Campaign Details
              </CardTitle>
              <CardDescription>
                Update your campaign name, target segment, and email template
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
                name="folder"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Folder (Optional)</FormLabel>
                    <div className="flex gap-2">
                      <Select
                        value={field.value || ""}
                        onValueChange={(value) => field.onChange(value === "_none" ? "" : value)}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-folder">
                            <SelectValue placeholder="Select a folder" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="_none">No folder</SelectItem>
                          {existingFolders.map((folder) => (
                            <SelectItem key={folder} value={folder}>
                              {folder}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input 
                        placeholder="Or type new folder name" 
                        value={field.value || ""}
                        onChange={(e) => field.onChange(e.target.value)}
                        className="flex-1"
                        data-testid="input-folder"
                      />
                    </div>
                    <FormDescription>
                      Select an existing folder or type a new name
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="segment_id"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>Target Segment</FormLabel>
                    <Popover open={segmentOpen} onOpenChange={setSegmentOpen}>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            role="combobox"
                            aria-expanded={segmentOpen}
                            className={cn(
                              "w-full justify-between",
                              !field.value && "text-muted-foreground"
                            )}
                            data-testid="select-segment"
                          >
                            {field.value
                              ? segmentOptions.find((s: Segment) => s._id === field.value)?.name
                              : "Search and select a segment..."}
                            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-[400px] p-0" align="start">
                        <Command shouldFilter={false}>
                          <CommandInput 
                            placeholder="Search segments..." 
                            value={segmentSearch}
                            onValueChange={setSegmentSearch}
                          />
                          <CommandList>
                            <CommandEmpty>No segments found.</CommandEmpty>
                            <CommandGroup>
                              {segmentOptions
                                .filter((s: Segment) => 
                                  s.name.toLowerCase().includes(segmentSearch.toLowerCase())
                                )
                                .map((segment: Segment) => (
                                  <CommandItem
                                    key={segment._id}
                                    value={segment._id}
                                    onSelect={() => {
                                      field.onChange(segment._id);
                                      setSegmentOpen(false);
                                      setSegmentSearch("");
                                    }}
                                  >
                                    <Check
                                      className={cn(
                                        "mr-2 h-4 w-4",
                                        field.value === segment._id ? "opacity-100" : "opacity-0"
                                      )}
                                    />
                                    <div className="flex flex-col">
                                      <span>{segment.name}</span>
                                      <span className="text-xs text-muted-foreground">
                                        {segment.userCount?.toLocaleString()} users
                                      </span>
                                    </div>
                                  </CommandItem>
                                ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                    {selectedSegment && (
                      <p className="text-sm text-gray-600 mt-1">
                        <Users className="h-4 w-4 inline mr-1" />
                        {selectedSegment.userCount?.toLocaleString()} users • {selectedSegment.description}
                      </p>
                    )}
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="sendgrid_template_id"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>Email Template</FormLabel>
                    <Popover open={templateOpen} onOpenChange={setTemplateOpen}>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            role="combobox"
                            aria-expanded={templateOpen}
                            className={cn(
                              "w-full justify-between",
                              !field.value && "text-muted-foreground"
                            )}
                            data-testid="select-template"
                          >
                            {field.value
                              ? templateOptions.find((t: SendGridTemplate) => t.id === field.value)?.name
                              : "Search and select a template..."}
                            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-[400px] p-0" align="start">
                        <Command shouldFilter={false}>
                          <CommandInput 
                            placeholder="Search templates..." 
                            value={templateSearch}
                            onValueChange={setTemplateSearch}
                          />
                          <CommandList>
                            <CommandEmpty>No templates found.</CommandEmpty>
                            <CommandGroup>
                              {templateOptions
                                .filter((t: SendGridTemplate) => 
                                  t.name.toLowerCase().includes(templateSearch.toLowerCase())
                                )
                                .map((template: SendGridTemplate) => (
                                  <CommandItem
                                    key={template.id}
                                    value={template.id}
                                    onSelect={() => {
                                      field.onChange(template.id);
                                      setTemplateOpen(false);
                                      setTemplateSearch("");
                                    }}
                                  >
                                    <Check
                                      className={cn(
                                        "mr-2 h-4 w-4",
                                        field.value === template.id ? "opacity-100" : "opacity-0"
                                      )}
                                    />
                                    <div className="flex flex-col">
                                      <span>{template.name}</span>
                                      <span className="text-xs text-muted-foreground">
                                        {template.versions?.length || 0} version(s)
                                      </span>
                                    </div>
                                  </CommandItem>
                                ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                    {selectedTemplate && (
                      <p className="text-sm text-gray-600 mt-1">
                        <Mail className="h-4 w-4 inline mr-1" />
                        {selectedTemplate.versions?.length || 0} version(s) • Updated {new Date(selectedTemplate.updated_at).toLocaleDateString()}
                      </p>
                    )}
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {selectedTemplateId && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Variable className="h-5 w-5" />
                  Template Variable Mapping
                </CardTitle>
                <CardDescription>
                  Map template variables to user data fields. Variables without a mapping will use the fallback value.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {variablesLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin mr-2" />
                    <span className="text-gray-600">Loading template variables...</span>
                  </div>
                ) : variableMappings.length === 0 ? (
                  <div className="flex items-center justify-center py-8 text-gray-500">
                    <AlertCircle className="h-5 w-5 mr-2" />
                    No variables found in this template
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[180px]">Template Variable</TableHead>
                        <TableHead>Map to User Fields</TableHead>
                        <TableHead className="w-[100px]">Separator</TableHead>
                        <TableHead className="w-[150px]">Fallback Value</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {variableMappings.map((mapping, index) => (
                        <TableRow key={mapping.variable}>
                          <TableCell>
                            <Badge variant="secondary" className="font-mono">
                              {`{{${mapping.variable}}}`}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button 
                                  variant="outline" 
                                  className="w-full justify-between"
                                  data-testid={`select-mapping-${mapping.variable}`}
                                >
                                  {mapping.fieldPaths.length === 0 ? (
                                    <span className="text-muted-foreground">Select fields...</span>
                                  ) : (
                                    <div className="flex flex-wrap gap-1 max-w-[280px] overflow-hidden">
                                      {mapping.fieldPaths.slice(0, 3).map(path => {
                                        const field = userFieldOptions.find((f: UserField) => f.path === path);
                                        return (
                                          <Badge key={path} variant="secondary" className="text-xs">
                                            {field?.label || path}
                                          </Badge>
                                        );
                                      })}
                                      {mapping.fieldPaths.length > 3 && (
                                        <Badge variant="outline" className="text-xs">
                                          +{mapping.fieldPaths.length - 3} more
                                        </Badge>
                                      )}
                                    </div>
                                  )}
                                  <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-[300px] p-0" align="start">
                                <div className="p-2 border-b">
                                  <p className="text-sm font-medium">Select fields to combine</p>
                                  <p className="text-xs text-muted-foreground">Fields will be joined with the separator</p>
                                </div>
                                <ScrollArea className="h-[250px]">
                                  <div className="p-2 space-y-1">
                                    {userFieldOptions.map((field: UserField) => (
                                      <div 
                                        key={field.path}
                                        className="flex items-center space-x-2 p-2 rounded hover:bg-accent cursor-pointer"
                                        onClick={() => toggleFieldPath(index, field.path)}
                                      >
                                        <Checkbox 
                                          checked={mapping.fieldPaths.includes(field.path)}
                                          data-testid={`checkbox-${mapping.variable}-${field.path}`}
                                        />
                                        <div className="flex-1">
                                          <p className="text-sm font-medium">{field.label}</p>
                                          <p className="text-xs text-muted-foreground font-mono">{field.path}</p>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </ScrollArea>
                                {mapping.fieldPaths.length > 0 && (
                                  <div className="p-2 border-t">
                                    <Button 
                                      variant="ghost" 
                                      size="sm" 
                                      className="w-full text-red-600 hover:text-red-700"
                                      onClick={() => updateMapping(index, 'fieldPaths', [])}
                                    >
                                      <X className="h-4 w-4 mr-1" />
                                      Clear all
                                    </Button>
                                  </div>
                                )}
                              </PopoverContent>
                            </Popover>
                          </TableCell>
                          <TableCell>
                            <Input
                              placeholder=" "
                              value={mapping.separator}
                              onChange={(e) => updateMapping(index, 'separator', e.target.value)}
                              className="w-[80px] text-center"
                              data-testid={`input-separator-${mapping.variable}`}
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              placeholder="Fallback"
                              value={mapping.fallback}
                              onChange={(e) => updateMapping(index, 'fallback', e.target.value)}
                              data-testid={`input-fallback-${mapping.variable}`}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}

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
                <Link href={`/campaigns/${campaignId}`}>
                  <Button 
                    type="button" 
                    variant="outline"
                    data-testid="button-cancel"
                  >
                    Cancel
                  </Button>
                </Link>
                <Button 
                  type="submit" 
                  disabled={updateMutation.isPending}
                  data-testid="button-save-campaign"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {updateMutation.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      </Form>
    </div>
  );
}
