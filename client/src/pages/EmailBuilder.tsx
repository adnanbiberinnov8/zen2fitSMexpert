import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { 
  Plus, 
  Layout, 
  Type, 
  Columns, 
  Grid3X3, 
  Image, 
  Square, 
  MousePointer,
  Trash2,
  Edit,
  Copy,
  Eye,
  ChevronDown,
  ChevronRight,
  Mail,
  Layers
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { EmailModule, EmailTemplate, ModuleType, moduleTypes } from "../../../shared/email-builder-schema";

const moduleTypeIcons: Record<ModuleType, any> = {
  hero: Layout,
  text: Type,
  "two-column": Columns,
  "product-grid": Grid3X3,
  footer: Square,
  spacer: Square,
  button: MousePointer,
  image: Image,
};

const moduleTypeLabels: Record<ModuleType, string> = {
  hero: "Hero Banner",
  text: "Text Block",
  "two-column": "Two Column",
  "product-grid": "Product Grid",
  footer: "Footer",
  spacer: "Spacer",
  button: "Button",
  image: "Image",
};

function ModuleCard({ module, onEdit, onDelete }: { 
  module: EmailModule; 
  onEdit: (module: EmailModule) => void;
  onDelete: (id: string) => void;
}) {
  const Icon = moduleTypeIcons[module.type] || Square;
  
  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-[#1E3A5F]/10">
              <Icon className="h-4 w-4 text-[#1E3A5F]" />
            </div>
            <div>
              <CardTitle className="text-base">{module.name}</CardTitle>
              <Badge variant="secondary" className="mt-1 text-xs">
                {moduleTypeLabels[module.type]}
              </Badge>
            </div>
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onEdit(module)}>
              <Edit className="h-4 w-4" />
            </Button>
            {!module.isDefault && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-600" onClick={() => onDelete(module._id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-gray-500">{module.description || "No description"}</p>
        {module.isDefault && (
          <Badge variant="outline" className="mt-2 text-xs">Default</Badge>
        )}
      </CardContent>
    </Card>
  );
}

function TemplateCard({ template, onEdit, onDelete, onDuplicate, onPreview }: { 
  template: EmailTemplate; 
  onEdit: (template: EmailTemplate) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onPreview: (id: string) => void;
}) {
  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className="text-base">{template.name}</CardTitle>
            <CardDescription className="mt-1">
              {template.modules.length} module{template.modules.length !== 1 ? 's' : ''}
            </CardDescription>
          </div>
          <Badge variant={template.status === "published" ? "default" : "secondary"}>
            {template.status}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-gray-500 mb-3">{template.description || "No description"}</p>
        {template.subject && (
          <p className="text-sm text-gray-600 mb-3">
            <span className="font-medium">Subject:</span> {template.subject}
          </p>
        )}
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => onPreview(template._id)}>
            <Eye className="h-3 w-3 mr-1" /> Preview
          </Button>
          <Link href={`/email-builder/${template._id}`}>
            <Button variant="outline" size="sm">
              <Edit className="h-3 w-3 mr-1" /> Edit
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => onDuplicate(template._id)}>
            <Copy className="h-3 w-3 mr-1" /> Clone
          </Button>
          <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600" onClick={() => onDelete(template._id)}>
            <Trash2 className="h-3 w-3 mr-1" /> Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

const templateVariables: Record<string, string[]> = {
  hero: ['bgColor', 'textColor', 'padding', 'headline', 'headlineSize', 'subheadline', 'buttonHtml', 'imageUrl', 'imageHtml', 'heroImgAlign', 'overlayColor'],
  text: ['bgColor', 'textColor', 'padding', 'content', 'fontSize', 'lineHeight', 'alignment'],
  button: ['buttonText', 'buttonUrl', 'buttonColor', 'buttonTextColor', 'borderRadius', 'padding'],
  image: ['imageUrl', 'imageAlt', 'imageWidth', 'alignment', 'bgColor', 'padding'],
  'product-grid': ['products', 'columns', 'bgColor', 'textColor', 'buttonColor', 'currency', 'showPrices', 'showButtons'],
  'two-column': ['leftContent', 'rightContent', 'bgColor', 'padding', 'gap'],
  footer: ['content', 'bgColor', 'textColor', 'links', 'socialLinks'],
  spacer: ['height', 'bgColor']
};

const styleOptions: Record<string, string[]> = {
  hero: ['minimal', 'classic', 'overlay', 'split', 'centered'],
  text: ['simple', 'featured', 'quote', 'callout'],
  button: ['solid', 'outline', 'pill', 'ghost'],
  image: ['full-width', 'rounded', 'framed', 'shadow'],
  'product-grid': ['grid', 'carousel', 'list', 'cards'],
  'two-column': [],
  footer: [],
  spacer: []
};

function CreateModuleDialog({ open, onOpenChange, editModule }: { 
  open: boolean; 
  onOpenChange: (open: boolean) => void;
  editModule?: EmailModule | null;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState<ModuleType>("text");
  const [description, setDescription] = useState("");
  const [htmlTemplate, setHtmlTemplate] = useState("");
  const [selectedStyle, setSelectedStyle] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");

  // Reset form when dialog opens/closes or editModule changes
  const resetForm = () => {
    if (editModule) {
      setName(editModule.name || "");
      setType(editModule.type || "text");
      setDescription(editModule.description || "");
      setHtmlTemplate(editModule.htmlTemplate || "");
      setSelectedStyle(editModule.config?.style || "");
    } else {
      setName("");
      setType("text");
      setDescription("");
      setHtmlTemplate("");
      setSelectedStyle("");
    }
  };

  // Generate preview HTML
  const generatePreview = () => {
    let html = htmlTemplate;
    html = html.replace(/\{\{bgColor\}\}/g, '#ffffff');
    html = html.replace(/\{\{textColor\}\}/g, '#333333');
    html = html.replace(/\{\{padding\}\}/g, '40px');
    html = html.replace(/\{\{headline\}\}/g, 'Sample Headline');
    html = html.replace(/\{\{headlineSize\}\}/g, '32px');
    html = html.replace(/\{\{subheadline\}\}/g, 'This is a sample subheadline text.');
    html = html.replace(/\{\{buttonHtml\}\}/g, '<a href="#" style="display: inline-block; background-color: #1E3A5F; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 4px;">Sample Button</a>');
    html = html.replace(/\{\{imageUrl\}\}/g, 'https://placehold.co/600x300/1E3A5F/ffffff?text=Sample+Image');
    html = html.replace(/\{\{imageHtml\}\}/g, '<img src="https://placehold.co/600x300/1E3A5F/ffffff?text=Sample+Image" alt="Sample" style="max-width: 100%; height: auto; display: block;" />');
    html = html.replace(/\{\{content\}\}/g, '<p>This is sample paragraph text.</p>');
    html = html.replace(/\{\{fontSize\}\}/g, '16px');
    html = html.replace(/\{\{lineHeight\}\}/g, '1.6');
    html = html.replace(/\{\{alignment\}\}/g, 'left');
    html = html.replace(/\{\{height\}\}/g, '30px');
    html = html.replace(/\{\{#if [^}]+\}\}/g, '');
    html = html.replace(/\{\{\/if\}\}/g, '');
    
    setPreviewHtml(`<!DOCTYPE html><html><head><style>body{margin:0;padding:20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f5f5f5;}table{border-collapse:collapse;}img{max-width:100%;height:auto;}</style></head><body>${html}</body></html>`);
  };

  // Effect to reset form when opening
  if (open && (editModule?.name !== name || (!editModule && name))) {
    // Only reset if the form doesn't match current editModule
  }

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await apiRequest(
        editModule ? `/api/email-builder/modules/${editModule._id}` : "/api/email-builder/modules",
        editModule ? "PATCH" : "POST",
        data
      );
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
      toast({ title: editModule ? "Module updated" : "Module created" });
      onOpenChange(false);
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    }
  });

  const handleSubmit = () => {
    const config: Record<string, any> = {};
    if (selectedStyle) {
      config.style = selectedStyle;
    }
    createMutation.mutate({ name, type, description, config, htmlTemplate });
  };

  const variables = templateVariables[type] || [];
  const styles = styleOptions[type] || [];

  return (
    <Dialog open={open} onOpenChange={(isOpen) => {
      if (isOpen) resetForm();
      onOpenChange(isOpen);
    }}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle>{editModule ? "Edit Module" : "Create Module"}</DialogTitle>
          <DialogDescription>
            {editModule ? "Update the module properties and HTML template" : "Create a new reusable email module"}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-6 h-[60vh] overflow-hidden">
          <div className="space-y-4 overflow-y-auto pr-2">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Module name" />
              </div>
              <div>
                <Label>Type</Label>
                <Select value={type} onValueChange={(v) => setType(v as ModuleType)} disabled={!!editModule}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {moduleTypes.map((t) => (
                      <SelectItem key={t} value={t}>{moduleTypeLabels[t]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {styles.length > 0 && (
              <div>
                <Label>Style Variant</Label>
                <Select value={selectedStyle} onValueChange={setSelectedStyle}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a style..." />
                  </SelectTrigger>
                  <SelectContent>
                    {styles.map((s) => (
                      <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-gray-500 mt-1">Available styles: {styles.join(', ')}</p>
              </div>
            )}
            
            <div>
              <Label>Description</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional description" rows={2} />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <Label>HTML Template</Label>
                <Button variant="ghost" size="sm" onClick={generatePreview}>
                  <Eye className="h-3 w-3 mr-1" /> Refresh Preview
                </Button>
              </div>
              <Textarea 
                value={htmlTemplate} 
                onChange={(e) => setHtmlTemplate(e.target.value)} 
                placeholder="Enter HTML template with {{variable}} placeholders..."
                rows={12}
                className="font-mono text-sm"
              />
            </div>

            <div>
              <Label className="text-xs text-gray-500">Available Variables (click to copy)</Label>
              <div className="flex flex-wrap gap-1 mt-1">
                {variables.map(v => (
                  <Badge 
                    key={v} 
                    variant="outline" 
                    className="font-mono text-xs cursor-pointer hover:bg-gray-100"
                    onClick={() => {
                      navigator.clipboard.writeText(`{{${v}}}`);
                      toast({ title: "Copied!", description: `{{${v}}}` });
                    }}
                  >
                    {`{{${v}}}`}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <div className="border rounded-lg overflow-hidden bg-gray-100 flex flex-col">
            <div className="bg-white px-3 py-2 border-b flex items-center gap-2">
              <Eye className="h-4 w-4 text-gray-500" />
              <span className="text-sm text-gray-600">Live Preview</span>
            </div>
            <iframe 
              srcDoc={previewHtml || `<!DOCTYPE html><html><body style="margin:0;padding:40px;font-family:sans-serif;color:#999;display:flex;align-items:center;justify-content:center;height:100%;text-align:center;"><div><p>Enter HTML template and click "Refresh Preview" to see a preview</p></div></body></html>`}
              className="flex-1 w-full border-0 bg-white"
              title="Module Preview"
              sandbox="allow-same-origin"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!name || createMutation.isPending}>
            {createMutation.isPending ? "Saving..." : editModule ? "Save Changes" : "Create Module"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateTemplateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState("");

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await apiRequest("/api/email-builder/templates", "POST", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/templates"] });
      toast({ title: "Template created" });
      onOpenChange(false);
      setName("");
      setDescription("");
      setSubject("");
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    }
  });

  const handleSubmit = () => {
    createMutation.mutate({ name, description, subject, modules: [], status: "draft" });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Email Template</DialogTitle>
          <DialogDescription>Create a new email template from modules</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Template Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Welcome Email" />
          </div>
          <div>
            <Label>Subject Line</Label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Welcome to our newsletter!" />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional description" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!name || createMutation.isPending}>
            {createMutation.isPending ? "Creating..." : "Create Template"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function EmailBuilder() {
  const { toast } = useToast();
  const [createModuleOpen, setCreateModuleOpen] = useState(false);
  const [createTemplateOpen, setCreateTemplateOpen] = useState(false);
  const [editModule, setEditModule] = useState<EmailModule | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [expandedTypes, setExpandedTypes] = useState<Record<string, boolean>>({});

  const { data: modules = [], isLoading: modulesLoading } = useQuery<EmailModule[]>({
    queryKey: ["/api/email-builder/modules"]
  });

  const { data: templates = [], isLoading: templatesLoading } = useQuery<EmailTemplate[]>({
    queryKey: ["/api/email-builder/templates"]
  });

  const deleteModuleMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest(`/api/email-builder/modules/${id}`, "DELETE");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
      toast({ title: "Module deleted" });
    }
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest(`/api/email-builder/templates/${id}`, "DELETE");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/templates"] });
      toast({ title: "Template deleted" });
    }
  });

  const duplicateTemplateMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest(`/api/email-builder/templates/${id}/duplicate`, "POST");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/templates"] });
      toast({ title: "Template duplicated" });
    }
  });

  const groupedModules = modules.reduce((acc, module) => {
    if (!acc[module.type]) acc[module.type] = [];
    acc[module.type].push(module);
    return acc;
  }, {} as Record<ModuleType, EmailModule[]>);

  const toggleType = (type: string) => {
    setExpandedTypes(prev => ({ ...prev, [type]: !prev[type] }));
  };

  const handleEditModule = (module: EmailModule) => {
    setEditModule(module);
    setCreateModuleOpen(true);
  };

  const handlePreview = (id: string) => {
    setPreviewUrl(`/api/email-builder/templates/${id}/render`);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#1E3A5F]">Email Builder</h1>
          <p className="text-gray-500">Create and manage email templates with reusable modules</p>
        </div>
      </div>

      <Tabs defaultValue="templates" className="space-y-6">
        <TabsList>
          <TabsTrigger value="templates" className="flex items-center gap-2">
            <Mail className="h-4 w-4" /> Templates
          </TabsTrigger>
          <TabsTrigger value="modules" className="flex items-center gap-2">
            <Layers className="h-4 w-4" /> Modules
          </TabsTrigger>
        </TabsList>

        <TabsContent value="templates">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-semibold">Email Templates</h2>
            <Button onClick={() => setCreateTemplateOpen(true)}>
              <Plus className="h-4 w-4 mr-2" /> New Template
            </Button>
          </div>
          
          {templatesLoading ? (
            <div className="text-center py-8 text-gray-500">Loading templates...</div>
          ) : templates.length === 0 ? (
            <Card className="p-8 text-center">
              <Mail className="h-12 w-12 mx-auto text-gray-300 mb-4" />
              <h3 className="text-lg font-medium mb-2">No templates yet</h3>
              <p className="text-gray-500 mb-4">Create your first email template to get started</p>
              <Button onClick={() => setCreateTemplateOpen(true)}>
                <Plus className="h-4 w-4 mr-2" /> Create Template
              </Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {templates.map((template) => (
                <TemplateCard
                  key={template._id}
                  template={template}
                  onEdit={() => {}}
                  onDelete={(id) => deleteTemplateMutation.mutate(id)}
                  onDuplicate={(id) => duplicateTemplateMutation.mutate(id)}
                  onPreview={handlePreview}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="modules">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-semibold">Module Library</h2>
            <Button onClick={() => { setEditModule(null); setCreateModuleOpen(true); }}>
              <Plus className="h-4 w-4 mr-2" /> New Module
            </Button>
          </div>

          {modulesLoading ? (
            <div className="text-center py-8 text-gray-500">Loading modules...</div>
          ) : modules.length === 0 ? (
            <Card className="p-8 text-center">
              <Layers className="h-12 w-12 mx-auto text-gray-300 mb-4" />
              <h3 className="text-lg font-medium mb-2">No modules yet</h3>
              <p className="text-gray-500 mb-4">Modules will be seeded automatically on first load</p>
            </Card>
          ) : (
            <div className="space-y-4">
              {Object.entries(groupedModules).map(([type, typeModules]) => {
                const Icon = moduleTypeIcons[type as ModuleType] || Square;
                const isExpanded = expandedTypes[type] !== false;
                
                return (
                  <div key={type} className="border rounded-lg">
                    <button
                      className="w-full p-4 flex items-center justify-between hover:bg-gray-50 transition-colors"
                      onClick={() => toggleType(type)}
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-[#1E3A5F]/10">
                          <Icon className="h-5 w-5 text-[#1E3A5F]" />
                        </div>
                        <span className="font-medium">{moduleTypeLabels[type as ModuleType]}</span>
                        <Badge variant="secondary">{typeModules.length}</Badge>
                      </div>
                      {isExpanded ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
                    </button>
                    {isExpanded && (
                      <div className="p-4 pt-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {typeModules.map((module) => (
                          <ModuleCard
                            key={module._id}
                            module={module}
                            onEdit={handleEditModule}
                            onDelete={(id) => deleteModuleMutation.mutate(id)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <CreateModuleDialog
        open={createModuleOpen}
        onOpenChange={(open) => { setCreateModuleOpen(open); if (!open) setEditModule(null); }}
        editModule={editModule}
      />

      <CreateTemplateDialog open={createTemplateOpen} onOpenChange={setCreateTemplateOpen} />

      {previewUrl && (
        <Dialog open={!!previewUrl} onOpenChange={() => setPreviewUrl(null)}>
          <DialogContent className="max-w-4xl h-[80vh] flex flex-col">
            <DialogHeader className="flex-shrink-0">
              <DialogTitle>Email Preview</DialogTitle>
            </DialogHeader>
            <div className="flex-1 min-h-0 overflow-hidden">
              <iframe src={previewUrl} className="w-full h-full border rounded" title="Email Preview" />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
