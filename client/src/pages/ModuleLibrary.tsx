import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowLeft, Plus, Edit2, Trash2, Copy, Lock, Layout, Square, Eye, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { 
  EmailModule, 
  ModuleType,
  reusableModuleTypes,
  supportedLanguages,
  languageLabels,
  SupportedLanguage,
  LanguageContent
} from "../../../shared/email-builder-schema";

const moduleTypeLabels: Record<ModuleType, string> = {
  header: "Header",
  hero: "Hero",
  text: "Text",
  "two-column": "Two Column",
  "product-grid": "Product Grid",
  footer: "Footer",
  spacer: "Spacer",
  button: "Button",
  image: "Image",
};

const moduleTypeIcons: Record<string, any> = {
  header: Layout,
  footer: Square,
};

function ModuleEditDialog({ module, onClose }: { module: EmailModule | null; onClose: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedLanguage>("sl");
  const [showPreview, setShowPreview] = useState(false);
  const [languageContent, setLanguageContent] = useState<Record<SupportedLanguage, string>>({
    sl: "", hr: "", sr: "", ro: "", bg: "", mk: "", bs: "", hu: ""
  });

  useEffect(() => {
    if (module) {
      setName(module.name);
      setDescription(module.description || "");
      
      // Load existing language content
      const moduleLanguages = (module.languages || {}) as Record<SupportedLanguage, LanguageContent | undefined>;
      const content: Record<SupportedLanguage, string> = {
        sl: "", hr: "", sr: "", ro: "", bg: "", mk: "", bs: "", hu: ""
      };
      supportedLanguages.forEach(lang => {
        // For each language, check languages[lang].htmlTemplate first
        // For SL, also fallback to main htmlTemplate field for backwards compatibility
        if (moduleLanguages[lang]?.htmlTemplate) {
          content[lang] = moduleLanguages[lang]!.htmlTemplate;
        } else if (lang === "sl" && module.htmlTemplate) {
          // Fallback to main htmlTemplate for SL (legacy content)
          content[lang] = module.htmlTemplate;
        }
      });
      setLanguageContent(content);
    }
  }, [module]);

  const updateLanguageContent = (lang: SupportedLanguage, html: string) => {
    setLanguageContent(prev => ({ ...prev, [lang]: html }));
  };

  const copyFromSlovenian = () => {
    const slContent = languageContent.sl;
    if (slContent && selectedLanguage !== "sl") {
      setLanguageContent(prev => ({ ...prev, [selectedLanguage]: slContent }));
      toast({ title: `Copied content from Slovenian to ${languageLabels[selectedLanguage]}` });
    }
  };

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!module) return;
      
      // Build languages object for saving
      const languages: Record<string, { htmlTemplate: string; linkPrefix: string }> = {};
      supportedLanguages.forEach(lang => {
        languages[lang] = {
          htmlTemplate: languageContent[lang] || "",
          linkPrefix: ""
        };
      });
      
      const response = await apiRequest(`/api/email-builder/modules/${module._id}`, "PATCH", {
        name,
        description,
        languages,
      });
      if (!response.ok) throw new Error("Failed to update module");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
      toast({ title: "Module updated successfully" });
      onClose();
    },
    onError: () => {
      toast({ title: "Failed to update module", variant: "destructive" });
    }
  });

  if (!module) return null;

  const currentHtml = languageContent[selectedLanguage] || "";

  return (
    <Dialog open={!!module} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit {module.type === "header" ? "Header" : "Footer"}: {module.name}</DialogTitle>
          <DialogDescription>
            Changes will apply to all templates using this module variant.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Module name"
              />
            </div>
            <div>
              <Label>Description</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief description"
              />
            </div>
          </div>

          <div className="border-t pt-4 mt-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="font-medium">HTML Content by Country</h4>
              <div className="flex items-center gap-2">
                {selectedLanguage !== "sl" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={copyFromSlovenian}
                    disabled={!languageContent.sl}
                  >
                    Copy from SL
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPreview(!showPreview)}
                >
                  <Eye className="h-4 w-4 mr-1" />
                  {showPreview ? "Edit" : "Preview"}
                </Button>
              </div>
            </div>
            
            <Tabs value={selectedLanguage} onValueChange={(v) => setSelectedLanguage(v as SupportedLanguage)}>
              <TabsList className="grid grid-cols-8 mb-4">
                {supportedLanguages.map(lang => (
                  <TabsTrigger 
                    key={lang} 
                    value={lang}
                    className={languageContent[lang] ? "data-[state=active]:bg-blue-500" : ""}
                  >
                    <span className="uppercase">{lang}</span>
                    {languageContent[lang] && <span className="ml-1 text-green-500">•</span>}
                  </TabsTrigger>
                ))}
              </TabsList>
              
              {supportedLanguages.map(lang => (
                <TabsContent key={lang} value={lang} className="mt-0">
                  <div className="text-sm text-gray-500 mb-2">
                    {languageLabels[lang]} content
                  </div>
                  {showPreview ? (
                    <div 
                      className="border rounded-lg p-4 bg-white min-h-[250px]"
                      dangerouslySetInnerHTML={{ __html: languageContent[lang] || "<p class='text-gray-400'>No HTML content for this language</p>" }}
                    />
                  ) : (
                    <Textarea
                      value={languageContent[lang] || ""}
                      onChange={(e) => updateLanguageContent(lang, e.target.value)}
                      placeholder={`Enter ${module.type} HTML content for ${languageLabels[lang]}...`}
                      rows={12}
                      className="font-mono text-sm"
                    />
                  )}
                </TabsContent>
              ))}
            </Tabs>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending}>
            {updateMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function ModuleLibrary() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [selectedType, setSelectedType] = useState<ModuleType>("header");
  const [editingModule, setEditingModule] = useState<EmailModule | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newModuleName, setNewModuleName] = useState("");
  const [newModuleDescription, setNewModuleDescription] = useState("");

  const { data: modules = [], isLoading } = useQuery<EmailModule[]>({
    queryKey: ["/api/email-builder/modules"]
  });

  const reusableModules = modules.filter(m => 
    reusableModuleTypes.includes(m.type as ModuleType)
  );

  const headerModules = reusableModules.filter(m => m.type === "header");
  const footerModules = reusableModules.filter(m => m.type === "footer");

  const createMutation = useMutation({
    mutationFn: async (data: { name: string; type: ModuleType; description: string }) => {
      const response = await apiRequest("/api/email-builder/modules", "POST", {
        name: data.name,
        type: data.type,
        description: data.description,
        config: data.type === "header" ? {
          backgroundColor: "#fffffe",
          logoUrl: "",
          logoWidth: "150px",
          logoAlt: "Logo",
          padding: "20px",
          alignment: "center",
        } : {
          backgroundColor: "#001931",
          textColor: "#ffffff",
          contactText: "",
          contactEmail: "",
          contactPhone: "",
        },
        htmlTemplate: "",
        isDefault: false,
        isReusable: true,
      });
      if (!response.ok) throw new Error("Failed to create module");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
      toast({ title: "Module created successfully" });
      setIsCreateOpen(false);
      setNewModuleName("");
      setNewModuleDescription("");
    },
    onError: () => {
      toast({ title: "Failed to create module", variant: "destructive" });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (moduleId: string) => {
      const response = await apiRequest(`/api/email-builder/modules/${moduleId}`, "DELETE");
      if (!response.ok) throw new Error("Failed to delete module");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
      toast({ title: "Module deleted" });
    },
    onError: () => {
      toast({ title: "Failed to delete module", variant: "destructive" });
    }
  });

  const cloneMutation = useMutation({
    mutationFn: async (module: EmailModule) => {
      const response = await apiRequest("/api/email-builder/modules", "POST", {
        name: `${module.name} (Copy)`,
        type: module.type,
        description: module.description,
        config: module.config,
        htmlTemplate: module.htmlTemplate,
        isDefault: false,
        isReusable: true,
      });
      if (!response.ok) throw new Error("Failed to clone module");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
      toast({ title: "Module cloned successfully" });
    },
    onError: () => {
      toast({ title: "Failed to clone module", variant: "destructive" });
    }
  });

  const setDefaultMutation = useMutation({
    mutationFn: async (moduleId: string) => {
      const response = await apiRequest(`/api/email-builder/modules/${moduleId}/set-default`, "POST");
      if (!response.ok) throw new Error("Failed to set as default");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
      toast({ title: "Default module updated" });
    },
    onError: () => {
      toast({ title: "Failed to set as default", variant: "destructive" });
    }
  });

  const handleCreate = () => {
    if (!newModuleName.trim()) {
      toast({ title: "Please enter a name", variant: "destructive" });
      return;
    }
    createMutation.mutate({
      name: newModuleName,
      type: selectedType,
      description: newModuleDescription,
    });
  };

  const ModuleCard = ({ module }: { module: EmailModule }) => {
    const Icon = moduleTypeIcons[module.type] || Layout;
    return (
      <Card className="hover:shadow-md transition-shadow">
        <CardHeader className="pb-2">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-gray-100 rounded">
                <Icon className="h-5 w-5 text-gray-600" />
              </div>
              <div>
                <CardTitle className="text-base">{module.name}</CardTitle>
                <CardDescription className="text-xs">{module.description || "No description"}</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {module.isDefault && (
                <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">Default</span>
              )}
              <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                <Lock className="h-3 w-3" /> Reusable
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2 justify-end">
            {!module.isDefault && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDefaultMutation.mutate(module._id)}
                disabled={setDefaultMutation.isPending}
              >
                <Star className="h-4 w-4 mr-1" /> Set Default
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => cloneMutation.mutate(module)}
              disabled={cloneMutation.isPending}
            >
              <Copy className="h-4 w-4 mr-1" /> Clone
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditingModule(module)}
            >
              <Edit2 className="h-4 w-4 mr-1" /> Edit
            </Button>
            {!module.isDefault && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  if (confirm("Are you sure you want to delete this module?")) {
                    deleteMutation.mutate(module._id);
                  }
                }}
                disabled={deleteMutation.isPending}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  };

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="animate-pulse">Loading module library...</div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/email-builder")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold">Global Modules</h1>
            <p className="text-gray-500">Manage reusable header and footer modules for brand consistency</p>
          </div>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
        <div className="flex items-start gap-3">
          <Lock className="h-5 w-5 text-amber-600 mt-0.5" />
          <div>
            <h3 className="font-medium text-amber-800">About Reusable Modules</h3>
            <p className="text-sm text-amber-700 mt-1">
              Header and Footer modules are locked components that cannot be edited directly in email templates. 
              Changes made here apply globally to all emails using that module variant, ensuring brand consistency 
              and legal compliance.
            </p>
          </div>
        </div>
      </div>

      <Tabs defaultValue="header" className="w-full">
        <div className="flex items-center justify-between mb-4">
          <TabsList>
            <TabsTrigger value="header">Headers ({headerModules.length})</TabsTrigger>
            <TabsTrigger value="footer">Footers ({footerModules.length})</TabsTrigger>
          </TabsList>
          <Button onClick={() => setIsCreateOpen(true)}>
            <Plus className="h-4 w-4 mr-2" /> Create Module
          </Button>
        </div>

        <TabsContent value="header">
          {headerModules.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-gray-500 mb-4">No header modules yet</p>
              <Button onClick={() => { setSelectedType("header"); setIsCreateOpen(true); }}>
                <Plus className="h-4 w-4 mr-2" /> Create Header
              </Button>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {headerModules.map(module => (
                <ModuleCard key={module._id} module={module} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="footer">
          {footerModules.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-gray-500 mb-4">No footer modules yet</p>
              <Button onClick={() => { setSelectedType("footer"); setIsCreateOpen(true); }}>
                <Plus className="h-4 w-4 mr-2" /> Create Footer
              </Button>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {footerModules.map(module => (
                <ModuleCard key={module._id} module={module} />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Module</DialogTitle>
            <DialogDescription>
              Create a new reusable module that can be used across all email templates.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>Module Type</Label>
              <div className="flex gap-2 mt-2">
                <Button
                  variant={selectedType === "header" ? "default" : "outline"}
                  onClick={() => setSelectedType("header")}
                >
                  <Layout className="h-4 w-4 mr-2" /> Header
                </Button>
                <Button
                  variant={selectedType === "footer" ? "default" : "outline"}
                  onClick={() => setSelectedType("footer")}
                >
                  <Square className="h-4 w-4 mr-2" /> Footer
                </Button>
              </div>
            </div>
            <div>
              <Label>Name</Label>
              <Input
                value={newModuleName}
                onChange={(e) => setNewModuleName(e.target.value)}
                placeholder={`e.g., ${selectedType === "header" ? "Minimal Header" : "Dark Footer"}`}
              />
            </div>
            <div>
              <Label>Description (optional)</Label>
              <Textarea
                value={newModuleDescription}
                onChange={(e) => setNewModuleDescription(e.target.value)}
                placeholder="Brief description of this module variant"
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create Module"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ModuleEditDialog
        module={editingModule}
        onClose={() => setEditingModule(null)}
      />
    </div>
  );
}
