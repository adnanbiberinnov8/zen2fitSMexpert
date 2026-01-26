import { useState, useEffect } from "react";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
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
  Check,
  Search
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const variableMappingSchema = z.object({
  variable: z.string(),
  fieldPaths: z.array(z.string()),
  fallback: z.string().optional(),
  separator: z.string().optional(),
});

const campaignCreateSchema = z.object({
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

type CampaignCreateForm = z.infer<typeof campaignCreateSchema>;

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

interface EmailBuilderTemplate {
  _id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

interface CombinedTemplate {
  id: string;
  name: string;
  type: 'sendgrid' | 'email-builder';
  updated_at: string;
  versions?: number;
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
  const [variableMappings, setVariableMappings] = useState<VariableMapping[]>([]);
  const [segmentOpen, setSegmentOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [segmentSearch, setSegmentSearch] = useState("");
  const [templateSearch, setTemplateSearch] = useState("");

  const form = useForm<CampaignCreateForm>({
    resolver: zodResolver(campaignCreateSchema),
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

  const { data: sendgridTemplates, isLoading: sendgridTemplatesLoading } = useQuery({
    queryKey: ["/api/sendgrid/templates"],
    enabled: true,
  });

  const { data: emailBuilderTemplates, isLoading: emailBuilderTemplatesLoading } = useQuery({
    queryKey: ["/api/email-builder/templates"],
    enabled: true,
  });

  const templatesLoading = sendgridTemplatesLoading || emailBuilderTemplatesLoading;

  const { data: segments, isLoading: segmentsLoading } = useQuery({
    queryKey: ["/api/segments"],
    enabled: true,
  });

  const { data: userFields } = useQuery({
    queryKey: ["/api/user-fields"],
    enabled: true,
  });

  const { data: templateVariables, isLoading: variablesLoading, isFetched: variablesFetched } = useQuery({
    queryKey: ["/api/sendgrid/templates", selectedTemplateId, "variables"],
    queryFn: async () => {
      if (!selectedTemplateId) return null;
      const response = await fetch(`/api/sendgrid/templates/${selectedTemplateId}/variables`);
      if (!response.ok) throw new Error("Failed to fetch template variables");
      return response.json();
    },
    enabled: !!selectedTemplateId,
  });

  // Update variable mappings when template variables are loaded
  useEffect(() => {
    if (templateVariables?.data?.variables) {
      const vars = templateVariables.data.variables as string[];
      setVariableMappings(vars.map((v: string) => ({
        variable: v,
        fieldPaths: [],
        fallback: "",
        separator: " ",
      })));
    }
  }, [templateVariables]);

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

  const onSubmit = async (data: CampaignCreateForm) => {
    // Process scheduling data
    let processedData = { ...data };
    
    if (data.schedule_enabled && data.schedule_date && data.schedule_time) {
      // Combine date and time to create a Unix timestamp
      const scheduledDateTime = new Date(`${data.schedule_date}T${data.schedule_time}:00`);
      processedData.send_at = scheduledDateTime.getTime();
    }
    
    // Add template config with variable mappings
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
    
    // Remove UI-only fields before sending to API
    delete processedData.schedule_enabled;
    delete processedData.schedule_date;
    delete processedData.schedule_time;
    
    createMutation.mutate(processedData);
  };

  const userFieldOptions = (userFields as any)?.data || [];

  // Combine SendGrid and Email Builder templates
  const sendgridTemplateOptions: CombinedTemplate[] = ((sendgridTemplates as any)?.data || []).map((t: SendGridTemplate) => ({
    id: t.id,
    name: t.name,
    type: 'sendgrid' as const,
    updated_at: t.updated_at,
    versions: t.versions?.length || 0
  }));
  
  const emailBuilderTemplateOptions: CombinedTemplate[] = (Array.isArray(emailBuilderTemplates) ? emailBuilderTemplates : []).map((t: EmailBuilderTemplate) => ({
    id: `eb_${t._id}`,
    name: t.name,
    type: 'email-builder' as const,
    updated_at: t.updatedAt || t.createdAt,
    versions: undefined
  }));
  
  const templateOptions: CombinedTemplate[] = [...emailBuilderTemplateOptions, ...sendgridTemplateOptions];
  const segmentOptions = (segments as any)?.data || [];

  const selectedSegment = segmentOptions.find((s: Segment) => s._id === form.watch("segment_id"));
  const selectedTemplate = templateOptions.find((t: CombinedTemplate) => t.id === form.watch("sendgrid_template_id"));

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
                  name="folder"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Folder (Optional)</FormLabel>
                      <FormControl>
                        <Input 
                          placeholder="e.g., Black Friday, Newsletters, Promotions" 
                          {...field} 
                          data-testid="input-folder"
                        />
                      </FormControl>
                      <FormDescription>
                        Group campaigns by folder for better organization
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
                                ? templateOptions.find((t: CombinedTemplate) => t.id === field.value)?.name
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
                                  .filter((t: CombinedTemplate) => 
                                    t.name.toLowerCase().includes(templateSearch.toLowerCase())
                                  )
                                  .map((template: CombinedTemplate) => (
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
                                        <div className="flex items-center gap-2">
                                          <span>{template.name}</span>
                                          <Badge variant={template.type === 'email-builder' ? 'default' : 'secondary'} className="text-xs px-1.5 py-0">
                                            {template.type === 'email-builder' ? 'Email Builder' : 'SendGrid'}
                                          </Badge>
                                        </div>
                                        <span className="text-xs text-muted-foreground">
                                          {template.type === 'sendgrid' 
                                            ? `${template.versions || 0} version(s)` 
                                            : 'Custom template'}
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

          {/* Template Variable Mapping */}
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