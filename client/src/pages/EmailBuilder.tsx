import { useState, useEffect } from "react";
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
  Layers,
  Globe,
  Languages,
  Loader2,
  Monitor,
  Smartphone,
  RefreshCw,
  Code,
  Share2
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
import { EmailModule, EmailTemplate, ModuleType, moduleTypes, supportedLanguages, languageLabels, SupportedLanguage, MultiLanguageContent, LanguageContent } from "../../../shared/email-builder-schema";

const moduleTypeIcons: Record<ModuleType, any> = {
  header: Layout,
  hero: Layout,
  text: Type,
  "two-column": Columns,
  products: Grid3X3,
  footer: Square,
  spacer: Square,
  button: MousePointer,
  image: Image,
};

const moduleTypeLabels: Record<ModuleType, string> = {
  header: "Header",
  hero: "Hero Banner",
  text: "Text Block",
  "two-column": "Two Column",
  products: "Products",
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
  const styles = styleOptions[module.type] || [];
  const currentStyle = module.config?.style;
  const styleLabel = styles.find(s => s.value === currentStyle)?.label;
  
  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10">
              <Icon className="h-4 w-4 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">{module.name}</CardTitle>
              <div className="flex gap-1 mt-1 flex-wrap">
                <Badge variant="secondary" className="text-xs">
                  {moduleTypeLabels[module.type]}
                </Badge>
                {styleLabel && (
                  <Badge variant="outline" className="text-xs bg-blue-50 text-blue-700 border-blue-200">
                    {styleLabel}
                  </Badge>
                )}
              </div>
            </div>
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onEdit(module)}>
              <Edit className="h-4 w-4" />
            </Button>
            {!module.isDefault && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-600" onClick={() => onDelete(module.id)}>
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

function TemplateCard({ template, onEdit, onDelete, onDuplicate, onPreview, onCreateSocial, socialPending }: {
  template: EmailTemplate;
  onEdit: (template: EmailTemplate) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onPreview: (id: string) => void;
  onCreateSocial: (id: string) => void;
  socialPending?: boolean;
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
          <Button variant="outline" size="sm" onClick={() => onPreview(template.id)}>
            <Eye className="h-3 w-3 mr-1" /> Preview
          </Button>
          <Link href={`/email-builder/${template.id}`}>
            <Button variant="outline" size="sm">
              <Edit className="h-3 w-3 mr-1" /> Edit
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => onDuplicate(template.id)}>
            <Copy className="h-3 w-3 mr-1" /> Clone
          </Button>
          <Button variant="outline" size="sm" onClick={() => onCreateSocial(template.id)} disabled={socialPending}>
            {socialPending ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Share2 className="h-3 w-3 mr-1" />} Social
          </Button>
          <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600" onClick={() => onDelete(template.id)}>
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
  products: ['pimProducts', 'pimCountry', 'style', 'productGap', 'fieldVisibility', 'buttonText', 'gridBgColor'],
  'two-column': ['leftContent', 'rightContent', 'bgColor', 'padding', 'gap'],
  footer: ['content', 'bgColor', 'textColor', 'links', 'socialLinks'],
  spacer: ['height', 'bgColor']
};

const styleOptions: Record<string, { value: string; label: string }[]> = {
  hero: [
    { value: 'universal', label: 'Universal' }
  ],
  text: [
    { value: 'simple', label: 'Simple - Plain text block' }
  ],
  button: [
    { value: 'regular', label: 'Regular' }
  ],
  image: [
    { value: 'regular', label: 'Regular' }
  ],
  products: [
    { value: 'compact', label: 'Compact (No Spacing)' },
    { value: 'spaced', label: 'Spaced (With Gap)' }
  ],
  'two-column': [],
  footer: [],
  spacer: []
};

const defaultLanguageContent = (): Record<SupportedLanguage, LanguageContent> => {
  const content: Record<string, LanguageContent> = {};
  supportedLanguages.forEach(lang => {
    content[lang] = { htmlTemplate: "", linkPrefix: "" };
  });
  return content as Record<SupportedLanguage, LanguageContent>;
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
  const [activeLanguage, setActiveLanguage] = useState<SupportedLanguage>("sl");
  const [languageContent, setLanguageContent] = useState<Record<SupportedLanguage, LanguageContent>>(defaultLanguageContent());
  const [isTranslating, setIsTranslating] = useState(false);
  const [activeTab, setActiveTab] = useState<"main" | "languages">("main");

  // Sync form state when dialog opens or editModule changes
  useEffect(() => {
    if (open) {
      if (editModule) {
        setName(editModule.name || "");
        setType(editModule.type || "text");
        setDescription(editModule.description || "");
        setHtmlTemplate(editModule.htmlTemplate || "");
        setSelectedStyle(editModule.config?.style || "");
        setLanguageContent(editModule.languages || defaultLanguageContent());
        setPreviewHtml("");
        setActiveLanguage("sl");
        setActiveTab("main");
      } else {
        setName("");
        setType("text");
        setDescription("");
        setHtmlTemplate("");
        setSelectedStyle("");
        setLanguageContent(defaultLanguageContent());
        setPreviewHtml("");
        setActiveLanguage("sl");
        setActiveTab("main");
      }
    }
  }, [open, editModule]);

  // Generate preview HTML
  const generatePreview = (htmlToPreview?: string) => {
    let html = htmlToPreview || (activeTab === "languages" ? languageContent[activeLanguage]?.htmlTemplate : htmlTemplate) || "";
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

  const updateLanguageContent = (lang: SupportedLanguage, field: keyof LanguageContent, value: string) => {
    setLanguageContent(prev => ({
      ...prev,
      [lang]: { ...prev[lang], [field]: value }
    }));
  };

  const copyToAllLanguages = () => {
    const sourceContent = languageContent[activeLanguage];
    const newContent = { ...languageContent };
    supportedLanguages.forEach(lang => {
      if (lang !== activeLanguage) {
        newContent[lang] = { ...sourceContent };
      }
    });
    setLanguageContent(newContent);
    toast({ title: "Copied to all languages", description: `Content from ${languageLabels[activeLanguage]} copied to all other languages` });
  };

  const translateToAllLanguages = async () => {
    const sourceHtml = languageContent[activeLanguage]?.htmlTemplate;
    if (!sourceHtml) {
      toast({ title: "No content to translate", description: "Please enter HTML content first", variant: "destructive" });
      return;
    }

    setIsTranslating(true);
    try {
      const response = await apiRequest("/api/email-builder/translate-all", "POST", {
        htmlContent: sourceHtml,
        sourceLanguage: activeLanguage
      });
      const data = await response.json();
      
      const newContent = { ...languageContent };
      Object.entries(data.translations).forEach(([lang, translated]) => {
        if (lang !== activeLanguage) {
          newContent[lang as SupportedLanguage] = {
            ...newContent[lang as SupportedLanguage],
            htmlTemplate: translated as string
          };
        }
      });
      setLanguageContent(newContent);
      toast({ title: "Translation complete", description: `Translated from ${languageLabels[activeLanguage]} to all languages` });
    } catch (error: any) {
      toast({ title: "Translation failed", description: error.message, variant: "destructive" });
    } finally {
      setIsTranslating(false);
    }
  };

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await apiRequest(
        editModule ? `/api/email-builder/modules/${editModule.id}` : "/api/email-builder/modules",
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
    const config: Record<string, any> = editModule?.config ? { ...editModule.config } : {};
    if (selectedStyle) {
      config.style = selectedStyle;
    }
    createMutation.mutate({ name, type, description, config, htmlTemplate, languages: languageContent });
  };

  const variables = templateVariables[type] || [];
  const styles = styleOptions[type] || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle>{editModule ? "Edit Module" : "Create Module"}</DialogTitle>
          <DialogDescription>
            {editModule ? "Update the module properties and HTML template" : "Create a new reusable email module"}
          </DialogDescription>
        </DialogHeader>
        
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "main" | "languages")} className="h-[60vh]">
          <TabsList className="mb-2">
            <TabsTrigger value="main">Main Template</TabsTrigger>
            <TabsTrigger value="languages" className="flex items-center gap-1">
              <Globe className="h-3 w-3" /> Languages (8)
            </TabsTrigger>
          </TabsList>

          <TabsContent value="main" className="h-[calc(100%-40px)] mt-0">
            <div className="grid grid-cols-2 gap-6 h-full overflow-hidden">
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
                          <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                
                <div>
                  <Label>Description</Label>
                  <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional description" rows={2} />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label>Default HTML Template</Label>
                    <Button variant="ghost" size="sm" onClick={() => generatePreview(htmlTemplate)}>
                      <Eye className="h-3 w-3 mr-1" /> Preview
                    </Button>
                  </div>
                  <Textarea 
                    value={htmlTemplate} 
                    onChange={(e) => setHtmlTemplate(e.target.value)} 
                    placeholder="Enter HTML template with {{variable}} placeholders..."
                    rows={10}
                    className="font-mono text-sm"
                  />
                </div>

                <div>
                  <Label className="text-xs text-gray-500">Variables (click to copy)</Label>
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
                  <span className="text-sm text-gray-600">Preview</span>
                </div>
                <iframe 
                  srcDoc={previewHtml || `<!DOCTYPE html><html><body style="margin:0;padding:40px;font-family:sans-serif;color:#999;display:flex;align-items:center;justify-content:center;height:100%;text-align:center;"><div><p>Click "Preview" to see the template</p></div></body></html>`}
                  className="flex-1 w-full border-0 bg-white"
                  title="Module Preview"
                  sandbox="allow-same-origin"
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="languages" className="h-[calc(100%-40px)] mt-0">
            <div className="grid grid-cols-2 gap-6 h-full overflow-hidden">
              <div className="space-y-4 overflow-y-auto pr-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Label>Language</Label>
                    <Select value={activeLanguage} onValueChange={(v) => setActiveLanguage(v as SupportedLanguage)}>
                      <SelectTrigger className="w-[180px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {supportedLanguages.map((lang) => (
                          <SelectItem key={lang} value={lang}>
                            <span className="uppercase font-medium mr-2">{lang}</span>
                            {languageLabels[lang]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={copyToAllLanguages}>
                      <Copy className="h-3 w-3 mr-1" /> Copy to All
                    </Button>
                    <Button variant="outline" size="sm" onClick={translateToAllLanguages} disabled={isTranslating}>
                      {isTranslating ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Languages className="h-3 w-3 mr-1" />}
                      {isTranslating ? "Translating..." : "AI Translate All"}
                    </Button>
                  </div>
                </div>

                <div>
                  <Label>Link Prefix for {languageLabels[activeLanguage]}</Label>
                  <Input 
                    value={languageContent[activeLanguage]?.linkPrefix || ""} 
                    onChange={(e) => updateLanguageContent(activeLanguage, "linkPrefix", e.target.value)} 
                    placeholder="e.g., https://example.com/sl/"
                  />
                  <p className="text-xs text-gray-500 mt-1">This prefix will be added to all links in this language version</p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label>HTML Template ({languageLabels[activeLanguage]})</Label>
                    <Button variant="ghost" size="sm" onClick={() => generatePreview()}>
                      <Eye className="h-3 w-3 mr-1" /> Preview
                    </Button>
                  </div>
                  <Textarea 
                    value={languageContent[activeLanguage]?.htmlTemplate || ""} 
                    onChange={(e) => updateLanguageContent(activeLanguage, "htmlTemplate", e.target.value)} 
                    placeholder="Enter translated HTML template..."
                    rows={12}
                    className="font-mono text-sm"
                  />
                </div>

                <div className="bg-gray-50 p-3 rounded-lg">
                  <Label className="text-xs text-gray-500">Language Status</Label>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {supportedLanguages.map(lang => {
                      const hasContent = (languageContent[lang]?.htmlTemplate || "").trim().length > 0;
                      return (
                        <Badge 
                          key={lang} 
                          variant={hasContent ? "default" : "outline"}
                          className={`cursor-pointer ${lang === activeLanguage ? "ring-2 ring-offset-1 ring-blue-500" : ""}`}
                          onClick={() => setActiveLanguage(lang)}
                        >
                          {lang.toUpperCase()}
                          {hasContent && " ✓"}
                        </Badge>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="border rounded-lg overflow-hidden bg-gray-100 flex flex-col">
                <div className="bg-white px-3 py-2 border-b flex items-center gap-2">
                  <Eye className="h-4 w-4 text-gray-500" />
                  <span className="text-sm text-gray-600">Preview ({languageLabels[activeLanguage]})</span>
                </div>
                <iframe 
                  srcDoc={previewHtml || `<!DOCTYPE html><html><body style="margin:0;padding:40px;font-family:sans-serif;color:#999;display:flex;align-items:center;justify-content:center;height:100%;text-align:center;"><div><p>Click "Preview" to see the template</p></div></body></html>`}
                  className="flex-1 w-full border-0 bg-white"
                  title="Module Preview"
                  sandbox="allow-same-origin"
                />
              </div>
            </div>
          </TabsContent>
        </Tabs>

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

export default function EmailBuilder({ embedded }: { embedded?: boolean } = {}) {
  const { toast } = useToast();
  const [createModuleOpen, setCreateModuleOpen] = useState(false);
  const [createTemplateOpen, setCreateTemplateOpen] = useState(false);
  const [editModule, setEditModule] = useState<EmailModule | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string>("");
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [showHtmlCode, setShowHtmlCode] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [expandedTypes, setExpandedTypes] = useState<Record<string, boolean>>({});
  const [socialDialogOpen, setSocialDialogOpen] = useState(false);
  const [socialTemplateId, setSocialTemplateId] = useState<string | null>(null);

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

  const createSocialMutation = useMutation({
    mutationFn: async ({ id, contentType }: { id: string; contentType: "post" | "story" }) => {
      const response = await apiRequest(`/api/email-builder/templates/${id}/to-social`, "POST", { contentType });
      return response.json();
    },
    onSuccess: (_, variables) => {
      const label = variables.contentType === "story" ? "Instagram story" : "Instagram post";
      toast({ title: `${label} created`, description: "View it on the Social Media page" });
      setSocialDialogOpen(false);
      setSocialTemplateId(null);
    },
    onError: (error: any) => {
      toast({ title: "Failed to create social post", description: error.message, variant: "destructive" });
    },
  });

  // Filter out header/footer modules - they are managed in Global Modules
  const editableModules = modules.filter(m => m.type !== "header" && m.type !== "footer");
  
  const groupedModules = editableModules.reduce((acc, module) => {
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

  const handlePreview = async (id: string) => {
    setPreviewUrl(`/api/email-builder/templates/${id}/render`);
    setPreviewLoading(true);
    setShowHtmlCode(false);
    setPreviewMode("desktop");
    try {
      const response = await fetch(`/api/email-builder/templates/${id}/render`);
      const html = await response.text();
      setPreviewHtml(html);
    } catch (error) {
      console.error("Failed to fetch preview:", error);
      setPreviewHtml("");
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <div className={embedded ? "" : "p-6 max-w-7xl mx-auto"}>
      {!embedded && (
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-primary">Email Builder</h1>
            <p className="text-gray-500">Create and manage email templates with reusable modules</p>
          </div>
        </div>
      )}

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
                  key={template.id}
                  template={template}
                  onEdit={() => {}}
                  onDelete={(id) => deleteTemplateMutation.mutate(id)}
                  onDuplicate={(id) => duplicateTemplateMutation.mutate(id)}
                  onPreview={handlePreview}
                  onCreateSocial={(id) => { setSocialTemplateId(id); setSocialDialogOpen(true); }}
                  socialPending={createSocialMutation.isPending && createSocialMutation.variables?.id === template.id}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="modules">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-semibold">Module Library</h2>
            <div className="flex gap-2">
              <Link href="/email-builder/images">
                <Button variant="outline">
                  <Image className="h-4 w-4 mr-2" /> Image Library
                </Button>
              </Link>
              <Link href="/email-builder/global-modules">
                <Button variant="outline">
                  <Globe className="h-4 w-4 mr-2" /> Global Modules
                </Button>
              </Link>
              <Button onClick={() => { setEditModule(null); setCreateModuleOpen(true); }}>
                <Plus className="h-4 w-4 mr-2" /> New Module
              </Button>
            </div>
          </div>

          {modulesLoading ? (
            <div className="text-center py-8 text-gray-500">Loading modules...</div>
          ) : editableModules.length === 0 ? (
            <Card className="p-8 text-center">
              <Layers className="h-12 w-12 mx-auto text-gray-300 mb-4" />
              <h3 className="text-lg font-medium mb-2">No editable modules yet</h3>
              <p className="text-gray-500 mb-4">Create modules like text, image, button, or product grid</p>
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
                        <div className="p-2 rounded-lg bg-primary/10">
                          <Icon className="h-5 w-5 text-primary" />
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
                            key={module.id}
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
        <Dialog open={!!previewUrl} onOpenChange={() => { setPreviewUrl(null); setPreviewHtml(""); setShowHtmlCode(false); }}>
          <DialogContent className="max-w-5xl h-[85vh] flex flex-col">
            <DialogHeader className="flex-shrink-0">
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle>Email Preview</DialogTitle>
                  <DialogDescription>Preview how your email will look on different devices</DialogDescription>
                </div>
                <div className="flex items-center gap-2 mr-8">
                  <Button
                    size="sm"
                    variant={previewMode === "desktop" && !showHtmlCode ? "default" : "outline"}
                    onClick={() => { setPreviewMode("desktop"); setShowHtmlCode(false); }}
                  >
                    <Monitor className="h-4 w-4 mr-1" /> Desktop
                  </Button>
                  <Button
                    size="sm"
                    variant={previewMode === "mobile" && !showHtmlCode ? "default" : "outline"}
                    onClick={() => { setPreviewMode("mobile"); setShowHtmlCode(false); }}
                  >
                    <Smartphone className="h-4 w-4 mr-1" /> Mobile
                  </Button>
                  <Button
                    size="sm"
                    variant={showHtmlCode ? "default" : "outline"}
                    onClick={() => setShowHtmlCode(!showHtmlCode)}
                  >
                    <Code className="h-4 w-4 mr-1" /> HTML
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handlePreview(previewUrl.split('/')[4])}
                    disabled={previewLoading}
                  >
                    <RefreshCw className={`h-4 w-4 ${previewLoading ? "animate-spin" : ""}`} />
                  </Button>
                </div>
              </div>
            </DialogHeader>
            <div className="flex-1 flex items-center justify-center bg-gray-100 rounded-lg overflow-hidden p-4 min-h-0">
              {showHtmlCode ? (
                <div className="w-full h-full bg-gray-900 rounded-lg overflow-auto">
                  <pre className="p-4 text-sm text-gray-100 font-mono whitespace-pre-wrap break-all">
                    {previewHtml || "Loading..."}
                  </pre>
                </div>
              ) : (
                <div 
                  className={`bg-white shadow-lg transition-all duration-300 overflow-auto ${
                    previewMode === "mobile" 
                      ? "w-[375px] h-full rounded-[32px] border-[8px] border-gray-800" 
                      : "w-full max-w-[700px] h-full rounded-lg"
                  }`}
                >
                  {previewLoading ? (
                    <div className="flex items-center justify-center h-full min-h-[500px]">
                      <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
                    </div>
                  ) : previewHtml ? (
                    <iframe
                      srcDoc={previewHtml}
                      className="w-full h-full border-0"
                      title="Email Preview"
                      style={{ minHeight: "600px", height: "100%" }}
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full min-h-[500px]">
                      <div className="text-gray-500">No preview content available</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Social content type selection dialog */}
      <Dialog open={socialDialogOpen} onOpenChange={(open) => {
        if (!createSocialMutation.isPending) {
          setSocialDialogOpen(open);
          if (!open) setSocialTemplateId(null);
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Instagram Content</DialogTitle>
            <DialogDescription>Choose the format for your Instagram content</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <button
              className="flex flex-col items-center gap-3 p-6 rounded-lg border-2 border-muted hover:border-primary hover:bg-accent transition-colors disabled:opacity-50 disabled:pointer-events-none"
              onClick={() => socialTemplateId && createSocialMutation.mutate({ id: socialTemplateId, contentType: "post" })}
              disabled={createSocialMutation.isPending}
            >
              {createSocialMutation.isPending && createSocialMutation.variables?.contentType === "post" ? (
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
              ) : (
                <Square className="h-10 w-10 text-primary" />
              )}
              <div className="text-center">
                <div className="font-semibold">Post</div>
                <div className="text-xs text-muted-foreground">1080 x 1080 (1:1)</div>
              </div>
            </button>
            <button
              className="flex flex-col items-center gap-3 p-6 rounded-lg border-2 border-muted hover:border-primary hover:bg-accent transition-colors disabled:opacity-50 disabled:pointer-events-none"
              onClick={() => socialTemplateId && createSocialMutation.mutate({ id: socialTemplateId, contentType: "story" })}
              disabled={createSocialMutation.isPending}
            >
              {createSocialMutation.isPending && createSocialMutation.variables?.contentType === "story" ? (
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
              ) : (
                <Smartphone className="h-10 w-10 text-primary" />
              )}
              <div className="text-center">
                <div className="font-semibold">Story</div>
                <div className="text-xs text-muted-foreground">1080 x 1920 (9:16)</div>
              </div>
            </button>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setSocialDialogOpen(false); setSocialTemplateId(null); }} disabled={createSocialMutation.isPending}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
