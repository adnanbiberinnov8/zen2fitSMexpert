import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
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
  Save,
  X,
  Code,
  Palette,
  RefreshCw
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { ModuleType, moduleTypes } from "../../../shared/email-builder-schema";

interface ModuleStyle {
  _id: string;
  moduleType: string;
  name: string;
  label: string;
  description: string;
  htmlTemplate: string;
  previewHtml: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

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

function StyleCard({ style, onEdit, onDelete, onDuplicate, onPreview, onToggleActive }: { 
  style: ModuleStyle; 
  onEdit: (style: ModuleStyle) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onPreview: (style: ModuleStyle) => void;
  onToggleActive: (id: string, isActive: boolean) => void;
}) {
  const Icon = moduleTypeIcons[style.moduleType as ModuleType] || Square;
  
  return (
    <Card className={`hover:shadow-md transition-shadow ${!style.isActive ? 'opacity-60' : ''}`}>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-[#1E3A5F]/10">
              <Icon className="h-4 w-4 text-[#1E3A5F]" />
            </div>
            <div>
              <CardTitle className="text-base">{style.label}</CardTitle>
              <div className="flex items-center gap-2 mt-1">
                <Badge variant="secondary" className="text-xs">
                  {style.name}
                </Badge>
                {style.isDefault && (
                  <Badge variant="outline" className="text-xs">Default</Badge>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Switch 
              checked={style.isActive} 
              onCheckedChange={(checked) => onToggleActive(style._id, checked)}
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-gray-500 mb-3">{style.description || "No description"}</p>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => onPreview(style)}>
            <Eye className="h-3 w-3 mr-1" /> Preview
          </Button>
          <Button variant="outline" size="sm" onClick={() => onEdit(style)}>
            <Edit className="h-3 w-3 mr-1" /> Edit
          </Button>
          <Button variant="outline" size="sm" onClick={() => onDuplicate(style._id)}>
            <Copy className="h-3 w-3 mr-1" /> Clone
          </Button>
          {!style.isDefault && (
            <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600" onClick={() => onDelete(style._id)}>
              <Trash2 className="h-3 w-3 mr-1" /> Delete
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function StyleEditor({ 
  style, 
  onSave, 
  onCancel,
  isNew = false 
}: { 
  style: ModuleStyle | null;
  onSave: (data: Partial<ModuleStyle>) => void;
  onCancel: () => void;
  isNew?: boolean;
}) {
  const [formData, setFormData] = useState({
    moduleType: style?.moduleType || 'hero',
    name: style?.name || '',
    label: style?.label || '',
    description: style?.description || '',
    htmlTemplate: style?.htmlTemplate || '',
    isActive: style?.isActive ?? true
  });
  const [previewHtml, setPreviewHtml] = useState('');
  const previewRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    generatePreview();
  }, [formData.htmlTemplate]);

  const generatePreview = () => {
    let html = formData.htmlTemplate;
    
    html = html.replace(/\{\{bgColor\}\}/g, '#ffffff');
    html = html.replace(/\{\{textColor\}\}/g, '#333333');
    html = html.replace(/\{\{padding\}\}/g, '40px');
    html = html.replace(/\{\{headline\}\}/g, 'Sample Headline');
    html = html.replace(/\{\{headlineSize\}\}/g, '32px');
    html = html.replace(/\{\{subheadline\}\}/g, 'This is a sample subheadline text that shows how content will appear.');
    html = html.replace(/\{\{buttonHtml\}\}/g, '<a href="#" style="display: inline-block; background-color: #1E3A5F; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 4px;">Sample Button</a>');
    html = html.replace(/\{\{imageUrl\}\}/g, 'https://placehold.co/600x300/1E3A5F/ffffff?text=Sample+Image');
    html = html.replace(/\{\{imageHtml\}\}/g, '<img src="https://placehold.co/600x300/1E3A5F/ffffff?text=Sample+Image" alt="Sample" style="max-width: 100%; height: auto; display: block;" />');
    html = html.replace(/\{\{heroImgAlign\}\}/g, 'center');
    html = html.replace(/\{\{overlayColor\}\}/g, 'rgba(0,0,0,0.5)');
    html = html.replace(/\{\{content\}\}/g, '<p>This is sample paragraph text that demonstrates how the text module will look. You can include <strong>bold text</strong>, <em>italic text</em>, and <a href="#">links</a>.</p>');
    html = html.replace(/\{\{fontSize\}\}/g, '16px');
    html = html.replace(/\{\{lineHeight\}\}/g, '1.6');
    html = html.replace(/\{\{alignment\}\}/g, 'left');
    html = html.replace(/\{\{#if [^}]+\}\}/g, '');
    html = html.replace(/\{\{\/if\}\}/g, '');
    
    const fullHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { margin: 0; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; }
            table { border-collapse: collapse; }
            img { max-width: 100%; height: auto; }
          </style>
        </head>
        <body>
          ${html}
        </body>
      </html>
    `;
    setPreviewHtml(fullHtml);
  };

  const variables = templateVariables[formData.moduleType] || [];

  return (
    <div className="grid grid-cols-2 gap-6 h-full">
      <div className="space-y-4 overflow-y-auto pr-4">
        <div className="grid grid-cols-2 gap-4">
          {isNew && (
            <div className="space-y-2">
              <Label>Module Type</Label>
              <Select 
                value={formData.moduleType} 
                onValueChange={(value) => setFormData(prev => ({ ...prev, moduleType: value }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {moduleTypes.map(type => (
                    <SelectItem key={type} value={type}>
                      {moduleTypeLabels[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-2">
            <Label>Style Name (slug)</Label>
            <Input 
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              placeholder="e.g., modern-dark"
              disabled={!isNew}
            />
          </div>
        </div>
        
        <div className="space-y-2">
          <Label>Display Label</Label>
          <Input 
            value={formData.label}
            onChange={(e) => setFormData(prev => ({ ...prev, label: e.target.value }))}
            placeholder="e.g., Modern Dark"
          />
        </div>
        
        <div className="space-y-2">
          <Label>Description</Label>
          <Textarea 
            value={formData.description}
            onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
            placeholder="Brief description of this style"
            rows={2}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>HTML Template</Label>
            <Button variant="ghost" size="sm" onClick={generatePreview}>
              <RefreshCw className="h-3 w-3 mr-1" /> Refresh Preview
            </Button>
          </div>
          <div className="border rounded-lg overflow-hidden">
            <div className="bg-gray-100 px-3 py-2 border-b flex items-center gap-2">
              <Code className="h-4 w-4 text-gray-500" />
              <span className="text-sm text-gray-600">Template Code</span>
            </div>
            <Textarea 
              value={formData.htmlTemplate}
              onChange={(e) => setFormData(prev => ({ ...prev, htmlTemplate: e.target.value }))}
              placeholder="Enter HTML template with {{variable}} placeholders..."
              rows={15}
              className="font-mono text-sm rounded-none border-0 focus-visible:ring-0"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Available Variables</Label>
          <div className="flex flex-wrap gap-1">
            {variables.map(v => (
              <Badge key={v} variant="outline" className="font-mono text-xs cursor-pointer hover:bg-gray-100"
                onClick={() => {
                  navigator.clipboard.writeText(`{{${v}}}`);
                }}>
                {`{{${v}}}`}
              </Badge>
            ))}
          </div>
          <p className="text-xs text-gray-500">Click to copy variable. Use Handlebars syntax for conditionals: {`{{#if variable}}...{{/if}}`}</p>
        </div>

        <div className="flex items-center gap-2">
          <Switch 
            checked={formData.isActive}
            onCheckedChange={(checked) => setFormData(prev => ({ ...prev, isActive: checked }))}
          />
          <Label>Active</Label>
        </div>

        <div className="flex gap-2 pt-4 border-t">
          <Button onClick={() => onSave(formData)} className="flex-1">
            <Save className="h-4 w-4 mr-2" /> Save Style
          </Button>
          <Button variant="outline" onClick={onCancel}>
            <X className="h-4 w-4 mr-2" /> Cancel
          </Button>
        </div>
      </div>

      <div className="border rounded-lg overflow-hidden bg-gray-100">
        <div className="bg-white px-3 py-2 border-b flex items-center gap-2">
          <Eye className="h-4 w-4 text-gray-500" />
          <span className="text-sm text-gray-600">Live Preview</span>
        </div>
        <iframe 
          ref={previewRef}
          srcDoc={previewHtml}
          className="w-full h-[calc(100%-40px)] border-0 bg-white"
          title="Style Preview"
          sandbox="allow-same-origin"
        />
      </div>
    </div>
  );
}

export default function EmailStyles() {
  const { toast } = useToast();
  const [selectedModuleType, setSelectedModuleType] = useState<string>("all");
  const [editingStyle, setEditingStyle] = useState<ModuleStyle | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [previewStyle, setPreviewStyle] = useState<ModuleStyle | null>(null);

  const { data: stylesData, isLoading } = useQuery({
    queryKey: ['/api/module-styles', selectedModuleType],
    queryFn: async () => {
      const params = selectedModuleType !== 'all' ? `?moduleType=${selectedModuleType}` : '';
      const res = await fetch(`/api/module-styles${params}`);
      return res.json();
    }
  });

  const styles: ModuleStyle[] = stylesData?.data || [];

  const createMutation = useMutation({
    mutationFn: async (data: Partial<ModuleStyle>) => {
      return apiRequest('/api/module-styles', 'POST', data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/module-styles'] });
      setIsCreating(false);
      toast({ title: "Style created successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error creating style", description: error.message, variant: "destructive" });
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<ModuleStyle> }) => {
      return apiRequest(`/api/module-styles/${id}`, 'PUT', data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/module-styles'] });
      setEditingStyle(null);
      toast({ title: "Style updated successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error updating style", description: error.message, variant: "destructive" });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(`/api/module-styles/${id}`, 'DELETE');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/module-styles'] });
      toast({ title: "Style deleted successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error deleting style", description: error.message, variant: "destructive" });
    }
  });

  const duplicateMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(`/api/module-styles/${id}/duplicate`, 'POST');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/module-styles'] });
      toast({ title: "Style duplicated successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error duplicating style", description: error.message, variant: "destructive" });
    }
  });

  const seedMutation = useMutation({
    mutationFn: async () => {
      return apiRequest('/api/module-styles/seed-defaults', 'POST');
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['/api/module-styles'] });
      toast({ title: "Default styles seeded", description: `Added ${data.data?.length || 0} styles` });
    },
    onError: (error: any) => {
      toast({ title: "Error seeding defaults", description: error.message, variant: "destructive" });
    }
  });

  const handleSave = (data: Partial<ModuleStyle>) => {
    if (editingStyle) {
      updateMutation.mutate({ id: editingStyle._id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleToggleActive = (id: string, isActive: boolean) => {
    updateMutation.mutate({ id, data: { isActive } });
  };

  const groupedStyles = styles.reduce((acc, style) => {
    if (!acc[style.moduleType]) acc[style.moduleType] = [];
    acc[style.moduleType].push(style);
    return acc;
  }, {} as Record<string, ModuleStyle[]>);

  if (editingStyle || isCreating) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="border-b bg-white sticky top-0 z-10">
          <div className="px-6 py-4">
            <h1 className="text-2xl font-bold text-gray-800">
              {isCreating ? 'Create New Style' : `Edit Style: ${editingStyle?.label}`}
            </h1>
          </div>
        </div>
        <div className="p-6 h-[calc(100vh-80px)]">
          <StyleEditor 
            style={editingStyle}
            onSave={handleSave}
            onCancel={() => { setEditingStyle(null); setIsCreating(false); }}
            isNew={isCreating}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="border-b bg-white sticky top-0 z-10">
        <div className="px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-[#1E3A5F]">
              <Palette className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">Email Styles</h1>
              <p className="text-sm text-gray-500">Manage visual styles for email modules</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => seedMutation.mutate()} disabled={seedMutation.isPending}>
              <RefreshCw className={`h-4 w-4 mr-2 ${seedMutation.isPending ? 'animate-spin' : ''}`} />
              Seed Defaults
            </Button>
            <Button onClick={() => setIsCreating(true)}>
              <Plus className="h-4 w-4 mr-2" /> New Style
            </Button>
          </div>
        </div>
      </div>

      <div className="p-6">
        <div className="mb-6">
          <Label className="mb-2 block">Filter by Module Type</Label>
          <Select value={selectedModuleType} onValueChange={setSelectedModuleType}>
            <SelectTrigger className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Module Types</SelectItem>
              {moduleTypes.map(type => (
                <SelectItem key={type} value={type}>
                  {moduleTypeLabels[type]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1E3A5F]"></div>
          </div>
        ) : styles.length === 0 ? (
          <Card className="p-12 text-center">
            <Palette className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-600 mb-2">No styles found</h3>
            <p className="text-gray-500 mb-4">Get started by seeding default styles or creating a new one.</p>
            <div className="flex gap-2 justify-center">
              <Button variant="outline" onClick={() => seedMutation.mutate()}>
                Seed Default Styles
              </Button>
              <Button onClick={() => setIsCreating(true)}>
                <Plus className="h-4 w-4 mr-2" /> Create Style
              </Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-8">
            {selectedModuleType === 'all' ? (
              Object.entries(groupedStyles).map(([moduleType, typeStyles]) => (
                <div key={moduleType}>
                  <h2 className="text-lg font-semibold text-gray-700 mb-4 flex items-center gap-2">
                    {(() => {
                      const Icon = moduleTypeIcons[moduleType as ModuleType] || Square;
                      return <Icon className="h-5 w-5" />;
                    })()}
                    {moduleTypeLabels[moduleType as ModuleType]} Styles
                    <Badge variant="secondary">{typeStyles.length}</Badge>
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {typeStyles.map(style => (
                      <StyleCard
                        key={style._id}
                        style={style}
                        onEdit={setEditingStyle}
                        onDelete={(id) => deleteMutation.mutate(id)}
                        onDuplicate={(id) => duplicateMutation.mutate(id)}
                        onPreview={setPreviewStyle}
                        onToggleActive={handleToggleActive}
                      />
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {styles.map(style => (
                  <StyleCard
                    key={style._id}
                    style={style}
                    onEdit={setEditingStyle}
                    onDelete={(id) => deleteMutation.mutate(id)}
                    onDuplicate={(id) => duplicateMutation.mutate(id)}
                    onPreview={setPreviewStyle}
                    onToggleActive={handleToggleActive}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog open={!!previewStyle} onOpenChange={() => setPreviewStyle(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>Preview: {previewStyle?.label}</DialogTitle>
            <DialogDescription>
              {moduleTypeLabels[previewStyle?.moduleType as ModuleType]} - {previewStyle?.name}
            </DialogDescription>
          </DialogHeader>
          {previewStyle && (
            <div className="border rounded-lg overflow-hidden bg-gray-100 h-[400px]">
              <iframe 
                srcDoc={(() => {
                  let html = previewStyle.htmlTemplate;
                  html = html.replace(/\{\{bgColor\}\}/g, '#ffffff');
                  html = html.replace(/\{\{textColor\}\}/g, '#333333');
                  html = html.replace(/\{\{padding\}\}/g, '40px');
                  html = html.replace(/\{\{headline\}\}/g, 'Sample Headline');
                  html = html.replace(/\{\{headlineSize\}\}/g, '32px');
                  html = html.replace(/\{\{subheadline\}\}/g, 'This is a sample subheadline text.');
                  html = html.replace(/\{\{buttonHtml\}\}/g, '<a href="#" style="display: inline-block; background-color: #1E3A5F; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 4px;">Sample Button</a>');
                  html = html.replace(/\{\{imageUrl\}\}/g, 'https://placehold.co/600x300/1E3A5F/ffffff?text=Sample+Image');
                  html = html.replace(/\{\{imageHtml\}\}/g, '<img src="https://placehold.co/600x300/1E3A5F/ffffff?text=Sample+Image" alt="Sample" style="max-width: 100%; height: auto; display: block;" />');
                  html = html.replace(/\{\{heroImgAlign\}\}/g, 'center');
                  html = html.replace(/\{\{overlayColor\}\}/g, 'rgba(0,0,0,0.5)');
                  html = html.replace(/\{\{content\}\}/g, '<p>This is sample paragraph text.</p>');
                  html = html.replace(/\{\{fontSize\}\}/g, '16px');
                  html = html.replace(/\{\{lineHeight\}\}/g, '1.6');
                  html = html.replace(/\{\{alignment\}\}/g, 'left');
                  html = html.replace(/\{\{#if [^}]+\}\}/g, '');
                  html = html.replace(/\{\{\/if\}\}/g, '');
                  return `<!DOCTYPE html><html><head><style>body{margin:0;padding:20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f5f5f5;}table{border-collapse:collapse;}img{max-width:100%;height:auto;}</style></head><body>${html}</body></html>`;
                })()}
                className="w-full h-full border-0 bg-white"
                title="Style Preview"
                sandbox="allow-same-origin"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
