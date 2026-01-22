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

function CreateModuleDialog({ open, onOpenChange, editModule }: { 
  open: boolean; 
  onOpenChange: (open: boolean) => void;
  editModule?: EmailModule | null;
}) {
  const { toast } = useToast();
  const [name, setName] = useState(editModule?.name || "");
  const [type, setType] = useState<ModuleType>(editModule?.type || "text");
  const [description, setDescription] = useState(editModule?.description || "");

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
      setName("");
      setType("text");
      setDescription("");
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    }
  });

  const handleSubmit = () => {
    createMutation.mutate({ name, type, description, config: {}, htmlTemplate: "" });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editModule ? "Edit Module" : "Create Module"}</DialogTitle>
          <DialogDescription>
            {editModule ? "Update the module properties" : "Create a new reusable email module"}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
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
          <div>
            <Label>Description</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional description" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!name || createMutation.isPending}>
            {createMutation.isPending ? "Saving..." : editModule ? "Save" : "Create"}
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
