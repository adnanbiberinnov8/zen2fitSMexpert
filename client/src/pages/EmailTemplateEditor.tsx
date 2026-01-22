import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { 
  ArrowLeft,
  Plus, 
  Trash2,
  Eye,
  Save,
  GripVertical,
  Settings,
  ChevronUp,
  ChevronDown,
  Layout,
  Type,
  Columns,
  Grid3X3,
  Image,
  Square,
  MousePointer
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { nanoid } from "nanoid";
import { 
  EmailModule, 
  EmailTemplate, 
  EmailTemplateModule,
  ModuleType, 
  dummyProducts 
} from "../../../shared/email-builder-schema";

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

interface ModuleInstance extends EmailTemplateModule {
  module: EmailModule;
}

function ModuleConfigPanel({ 
  instance, 
  onUpdate 
}: { 
  instance: ModuleInstance; 
  onUpdate: (config: Record<string, any>) => void;
}) {
  const [config, setConfig] = useState(instance.config);

  const updateField = (key: string, value: any) => {
    const newConfig = { ...config, [key]: value };
    setConfig(newConfig);
    onUpdate(newConfig);
  };

  const moduleType = instance.module.type;

  return (
    <div className="space-y-4 p-4">
      <h3 className="font-semibold">{instance.module.name} Settings</h3>
      
      <div>
        <Label>Background Color</Label>
        <div className="flex gap-2">
          <Input
            type="color"
            value={config.backgroundColor || instance.module.config.backgroundColor || "#ffffff"}
            onChange={(e) => updateField("backgroundColor", e.target.value)}
            className="w-12 h-10 p-1"
          />
          <Input
            value={config.backgroundColor || instance.module.config.backgroundColor || "#ffffff"}
            onChange={(e) => updateField("backgroundColor", e.target.value)}
            className="flex-1"
          />
        </div>
      </div>

      {(moduleType === "hero" || moduleType === "text" || moduleType === "footer") && (
        <div>
          <Label>Text Color</Label>
          <div className="flex gap-2">
            <Input
              type="color"
              value={config.textColor || instance.module.config.textColor || "#333333"}
              onChange={(e) => updateField("textColor", e.target.value)}
              className="w-12 h-10 p-1"
            />
            <Input
              value={config.textColor || instance.module.config.textColor || "#333333"}
              onChange={(e) => updateField("textColor", e.target.value)}
              className="flex-1"
            />
          </div>
        </div>
      )}

      {moduleType === "hero" && (
        <>
          <div>
            <Label>Image URL</Label>
            <Input
              value={config.imageUrl || instance.module.config.imageUrl || ""}
              onChange={(e) => updateField("imageUrl", e.target.value)}
              placeholder="https://example.com/image.jpg"
            />
          </div>
          <div>
            <Label>Headline</Label>
            <Input
              value={config.headline || instance.module.config.headline || ""}
              onChange={(e) => updateField("headline", e.target.value)}
            />
          </div>
          <div>
            <Label>Subheadline</Label>
            <Input
              value={config.subheadline || instance.module.config.subheadline || ""}
              onChange={(e) => updateField("subheadline", e.target.value)}
            />
          </div>
          <div>
            <Label>Button Text</Label>
            <Input
              value={config.buttonText || instance.module.config.buttonText || ""}
              onChange={(e) => updateField("buttonText", e.target.value)}
            />
          </div>
          <div>
            <Label>Button URL</Label>
            <Input
              value={config.buttonUrl || instance.module.config.buttonUrl || ""}
              onChange={(e) => updateField("buttonUrl", e.target.value)}
            />
          </div>
          <div>
            <Label>Button Color</Label>
            <div className="flex gap-2">
              <Input
                type="color"
                value={config.buttonColor || instance.module.config.buttonColor || "#1E3A5F"}
                onChange={(e) => updateField("buttonColor", e.target.value)}
                className="w-12 h-10 p-1"
              />
              <Input
                value={config.buttonColor || instance.module.config.buttonColor || "#1E3A5F"}
                onChange={(e) => updateField("buttonColor", e.target.value)}
                className="flex-1"
              />
            </div>
          </div>
        </>
      )}

      {moduleType === "text" && (
        <div>
          <Label>Content (HTML)</Label>
          <Textarea
            value={config.content || instance.module.config.content || ""}
            onChange={(e) => updateField("content", e.target.value)}
            rows={6}
          />
        </div>
      )}

      {moduleType === "two-column" && (
        <>
          <div>
            <Label>Column Ratio</Label>
            <Select
              value={config.columnRatio || instance.module.config.columnRatio || "50-50"}
              onValueChange={(v) => updateField("columnRatio", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="50-50">50% - 50%</SelectItem>
                <SelectItem value="60-40">60% - 40%</SelectItem>
                <SelectItem value="40-60">40% - 60%</SelectItem>
                <SelectItem value="70-30">70% - 30%</SelectItem>
                <SelectItem value="30-70">30% - 70%</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Left Content (HTML)</Label>
            <Textarea
              value={config.leftContent || instance.module.config.leftContent || ""}
              onChange={(e) => updateField("leftContent", e.target.value)}
              rows={4}
            />
          </div>
          <div>
            <Label>Right Content (HTML)</Label>
            <Textarea
              value={config.rightContent || instance.module.config.rightContent || ""}
              onChange={(e) => updateField("rightContent", e.target.value)}
              rows={4}
            />
          </div>
        </>
      )}

      {moduleType === "product-grid" && (
        <>
          <div>
            <Label>Columns</Label>
            <Select
              value={String(config.columns || instance.module.config.columns || 2)}
              onValueChange={(v) => updateField("columns", parseInt(v))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1 Column</SelectItem>
                <SelectItem value="2">2 Columns</SelectItem>
                <SelectItem value="3">3 Columns</SelectItem>
                <SelectItem value="4">4 Columns</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={config.showPrice ?? instance.module.config.showPrice ?? true}
              onCheckedChange={(v) => updateField("showPrice", v)}
            />
            <Label>Show Price</Label>
          </div>
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={config.showDescription ?? instance.module.config.showDescription ?? true}
              onCheckedChange={(v) => updateField("showDescription", v)}
            />
            <Label>Show Description</Label>
          </div>
          <div>
            <Label>Button Text</Label>
            <Input
              value={config.buttonText || instance.module.config.buttonText || ""}
              onChange={(e) => updateField("buttonText", e.target.value)}
            />
          </div>
          <div>
            <Label>Select Products</Label>
            <div className="space-y-2 mt-2 max-h-48 overflow-y-auto border rounded p-2">
              {dummyProducts.map((product) => (
                <div key={product.id} className="flex items-center space-x-2">
                  <Checkbox
                    checked={(config.productIds || instance.module.config.productIds || []).includes(product.id)}
                    onCheckedChange={(checked) => {
                      const currentIds = config.productIds || instance.module.config.productIds || [];
                      const newIds = checked 
                        ? [...currentIds, product.id]
                        : currentIds.filter((id: string) => id !== product.id);
                      updateField("productIds", newIds);
                    }}
                  />
                  <Label className="text-sm">{product.name} - {product.price} {product.currency}</Label>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {moduleType === "footer" && (
        <>
          <div>
            <Label>Company Name</Label>
            <Input
              value={config.companyName || instance.module.config.companyName || ""}
              onChange={(e) => updateField("companyName", e.target.value)}
            />
          </div>
          <div>
            <Label>Address</Label>
            <Textarea
              value={config.address || instance.module.config.address || ""}
              onChange={(e) => updateField("address", e.target.value)}
              rows={2}
            />
          </div>
          <div>
            <Label>Unsubscribe Text</Label>
            <Input
              value={config.unsubscribeText || instance.module.config.unsubscribeText || ""}
              onChange={(e) => updateField("unsubscribeText", e.target.value)}
            />
          </div>
        </>
      )}

      {moduleType === "spacer" && (
        <div>
          <Label>Height</Label>
          <Select
            value={config.height || instance.module.config.height || "30px"}
            onValueChange={(v) => updateField("height", v)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10px">10px</SelectItem>
              <SelectItem value="20px">20px</SelectItem>
              <SelectItem value="30px">30px</SelectItem>
              <SelectItem value="50px">50px</SelectItem>
              <SelectItem value="80px">80px</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {moduleType === "button" && (
        <>
          <div>
            <Label>Button Text</Label>
            <Input
              value={config.text || instance.module.config.text || ""}
              onChange={(e) => updateField("text", e.target.value)}
            />
          </div>
          <div>
            <Label>URL</Label>
            <Input
              value={config.url || instance.module.config.url || ""}
              onChange={(e) => updateField("url", e.target.value)}
            />
          </div>
          <div>
            <Label>Button Color</Label>
            <div className="flex gap-2">
              <Input
                type="color"
                value={config.buttonColor || instance.module.config.buttonColor || "#1E3A5F"}
                onChange={(e) => updateField("buttonColor", e.target.value)}
                className="w-12 h-10 p-1"
              />
              <Input
                value={config.buttonColor || instance.module.config.buttonColor || "#1E3A5F"}
                onChange={(e) => updateField("buttonColor", e.target.value)}
                className="flex-1"
              />
            </div>
          </div>
          <div>
            <Label>Alignment</Label>
            <Select
              value={config.alignment || instance.module.config.alignment || "center"}
              onValueChange={(v) => updateField("alignment", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="left">Left</SelectItem>
                <SelectItem value="center">Center</SelectItem>
                <SelectItem value="right">Right</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      )}

      {moduleType === "image" && (
        <>
          <div>
            <Label>Image URL</Label>
            <Input
              value={config.imageUrl || instance.module.config.imageUrl || ""}
              onChange={(e) => updateField("imageUrl", e.target.value)}
              placeholder="https://example.com/image.jpg"
            />
          </div>
          <div>
            <Label>Alt Text</Label>
            <Input
              value={config.imageAlt || instance.module.config.imageAlt || ""}
              onChange={(e) => updateField("imageAlt", e.target.value)}
            />
          </div>
          <div>
            <Label>Link URL (optional)</Label>
            <Input
              value={config.linkUrl || instance.module.config.linkUrl || ""}
              onChange={(e) => updateField("linkUrl", e.target.value)}
            />
          </div>
          <div>
            <Label>Width</Label>
            <Select
              value={config.width || instance.module.config.width || "100%"}
              onValueChange={(v) => updateField("width", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="100%">100%</SelectItem>
                <SelectItem value="75%">75%</SelectItem>
                <SelectItem value="50%">50%</SelectItem>
                <SelectItem value="300px">300px</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      )}
    </div>
  );
}

export default function EmailTemplateEditor() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [preheader, setPreheader] = useState("");
  const [description, setDescription] = useState("");
  const [modules, setModules] = useState<ModuleInstance[]>([]);
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [addModuleOpen, setAddModuleOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  const { data: template, isLoading: templateLoading } = useQuery<EmailTemplate>({
    queryKey: ["/api/email-builder/templates", id],
    enabled: !!id
  });

  const { data: availableModules = [] } = useQuery<EmailModule[]>({
    queryKey: ["/api/email-builder/modules"]
  });

  useEffect(() => {
    if (template && availableModules.length > 0) {
      setName(template.name);
      setSubject(template.subject);
      setPreheader(template.preheader);
      setDescription(template.description);
      
      const moduleMap = new Map(availableModules.map(m => [m._id, m]));
      const instances: ModuleInstance[] = template.modules
        .map(tm => {
          const mod = moduleMap.get(tm.moduleId);
          if (!mod) return null;
          return { ...tm, module: mod };
        })
        .filter((m): m is ModuleInstance => m !== null)
        .sort((a, b) => a.order - b.order);
      
      setModules(instances);
    }
  }, [template, availableModules]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const data = {
        name,
        subject,
        preheader,
        description,
        modules: modules.map((m, idx) => ({
          moduleId: m.moduleId,
          instanceId: m.instanceId,
          config: m.config,
          order: idx
        }))
      };
      const response = await apiRequest(`/api/email-builder/templates/${id}`, "PATCH", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/templates"] });
      toast({ title: "Template saved" });
      setHasChanges(false);
    },
    onError: (error: any) => {
      toast({ title: "Error saving template", description: error.message, variant: "destructive" });
    }
  });

  const addModule = (module: EmailModule) => {
    const newInstance: ModuleInstance = {
      moduleId: module._id,
      instanceId: nanoid(),
      config: {},
      order: modules.length,
      module
    };
    setModules([...modules, newInstance]);
    setHasChanges(true);
    setAddModuleOpen(false);
  };

  const removeModule = (instanceId: string) => {
    setModules(modules.filter(m => m.instanceId !== instanceId));
    setHasChanges(true);
    if (selectedModule === instanceId) {
      setSelectedModule(null);
    }
  };

  const moveModule = (instanceId: string, direction: "up" | "down") => {
    const idx = modules.findIndex(m => m.instanceId === instanceId);
    if (idx === -1) return;
    
    const newIdx = direction === "up" ? idx - 1 : idx + 1;
    if (newIdx < 0 || newIdx >= modules.length) return;
    
    const newModules = [...modules];
    [newModules[idx], newModules[newIdx]] = [newModules[newIdx], newModules[idx]];
    setModules(newModules);
    setHasChanges(true);
  };

  const updateModuleConfig = (instanceId: string, config: Record<string, any>) => {
    setModules(modules.map(m => 
      m.instanceId === instanceId ? { ...m, config } : m
    ));
    setHasChanges(true);
  };

  const selectedInstance = modules.find(m => m.instanceId === selectedModule);

  if (templateLoading) {
    return (
      <div className="p-6 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1E3A5F]"></div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="border-b bg-white p-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => navigate("/email-builder")}>
            <ArrowLeft className="h-4 w-4 mr-2" /> Back
          </Button>
          <div>
            <Input
              value={name}
              onChange={(e) => { setName(e.target.value); setHasChanges(true); }}
              className="text-lg font-semibold border-0 p-0 h-auto focus-visible:ring-0"
              placeholder="Template name"
            />
          </div>
          {hasChanges && (
            <Badge variant="secondary">Unsaved changes</Badge>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-4 w-4 mr-2" /> Preview
          </Button>
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
            <Save className="h-4 w-4 mr-2" /> {saveMutation.isPending ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="w-80 border-r bg-gray-50 p-4 overflow-y-auto">
          <div className="space-y-4 mb-6">
            <div>
              <Label>Subject Line</Label>
              <Input
                value={subject}
                onChange={(e) => { setSubject(e.target.value); setHasChanges(true); }}
                placeholder="Email subject"
              />
            </div>
            <div>
              <Label>Preheader</Label>
              <Input
                value={preheader}
                onChange={(e) => { setPreheader(e.target.value); setHasChanges(true); }}
                placeholder="Preview text"
              />
            </div>
          </div>

          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold">Modules</h3>
            <Button size="sm" onClick={() => setAddModuleOpen(true)}>
              <Plus className="h-4 w-4 mr-1" /> Add
            </Button>
          </div>

          {modules.length === 0 ? (
            <Card className="p-4 text-center text-gray-500">
              <p className="text-sm">No modules added yet</p>
              <Button variant="link" size="sm" onClick={() => setAddModuleOpen(true)}>
                Add your first module
              </Button>
            </Card>
          ) : (
            <div className="space-y-2">
              {modules.map((instance, idx) => {
                const Icon = moduleTypeIcons[instance.module.type] || Square;
                const isSelected = selectedModule === instance.instanceId;
                
                return (
                  <Card 
                    key={instance.instanceId}
                    className={`cursor-pointer transition-all ${isSelected ? 'ring-2 ring-[#1E3A5F]' : 'hover:shadow-md'}`}
                    onClick={() => setSelectedModule(instance.instanceId)}
                  >
                    <CardContent className="p-3 flex items-center gap-2">
                      <GripVertical className="h-4 w-4 text-gray-400 cursor-move" />
                      <div className="p-1.5 rounded bg-[#1E3A5F]/10">
                        <Icon className="h-3 w-3 text-[#1E3A5F]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{instance.module.name}</p>
                        <p className="text-xs text-gray-500">{moduleTypeLabels[instance.module.type]}</p>
                      </div>
                      <div className="flex flex-col">
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6"
                          disabled={idx === 0}
                          onClick={(e) => { e.stopPropagation(); moveModule(instance.instanceId, "up"); }}
                        >
                          <ChevronUp className="h-3 w-3" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6"
                          disabled={idx === modules.length - 1}
                          onClick={(e) => { e.stopPropagation(); moveModule(instance.instanceId, "down"); }}
                        >
                          <ChevronDown className="h-3 w-3" />
                        </Button>
                      </div>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="h-6 w-6 text-red-500 hover:text-red-600"
                        onClick={(e) => { e.stopPropagation(); removeModule(instance.instanceId); }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 bg-gray-100 p-6 overflow-y-auto">
          <div className="max-w-2xl mx-auto bg-white shadow-lg rounded-lg overflow-hidden">
            {modules.length === 0 ? (
              <div className="p-12 text-center text-gray-500">
                <p>Add modules to build your email</p>
              </div>
            ) : (
              <div>
                {modules.map((instance) => (
                  <div
                    key={instance.instanceId}
                    className={`border-2 border-transparent transition-all ${
                      selectedModule === instance.instanceId ? 'border-[#1E3A5F]' : 'hover:border-gray-300'
                    }`}
                    onClick={() => setSelectedModule(instance.instanceId)}
                  >
                    <ModulePreview instance={instance} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {selectedInstance && (
          <div className="w-80 border-l bg-white overflow-y-auto">
            <ModuleConfigPanel
              key={selectedInstance.instanceId}
              instance={selectedInstance}
              onUpdate={(config) => updateModuleConfig(selectedInstance.instanceId, config)}
            />
          </div>
        )}
      </div>

      <Dialog open={addModuleOpen} onOpenChange={setAddModuleOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add Module</DialogTitle>
            <DialogDescription>Select a module to add to your email</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
            {availableModules.map((module) => {
              const Icon = moduleTypeIcons[module.type] || Square;
              return (
                <Card
                  key={module._id}
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => addModule(module)}
                >
                  <CardContent className="p-4 text-center">
                    <div className="p-3 rounded-lg bg-[#1E3A5F]/10 inline-block mb-2">
                      <Icon className="h-6 w-6 text-[#1E3A5F]" />
                    </div>
                    <p className="font-medium text-sm">{module.name}</p>
                    <p className="text-xs text-gray-500">{moduleTypeLabels[module.type]}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-4xl h-[80vh]">
          <DialogHeader>
            <DialogTitle>Email Preview</DialogTitle>
          </DialogHeader>
          <iframe
            src={`/api/email-builder/templates/${id}/render`}
            className="w-full h-full border rounded"
            title="Email Preview"
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ModulePreview({ instance }: { instance: ModuleInstance }) {
  const config = { ...instance.module.config, ...instance.config };
  const type = instance.module.type;

  switch (type) {
    case "hero":
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "40px 20px", textAlign: "center" }}>
          {config.imageUrl && (
            <img src={config.imageUrl} alt="" style={{ maxWidth: "100%", marginBottom: "20px" }} />
          )}
          {config.headline && (
            <h1 style={{ color: config.textColor || "#333", fontSize: "28px", margin: "0 0 10px" }}>
              {config.headline}
            </h1>
          )}
          {config.subheadline && (
            <p style={{ color: config.textColor || "#666", fontSize: "16px", margin: "0 0 20px" }}>
              {config.subheadline}
            </p>
          )}
          {config.buttonText && (
            <button 
              style={{ 
                backgroundColor: config.buttonColor || "#1E3A5F", 
                color: "#fff", 
                padding: "12px 24px", 
                border: "none", 
                borderRadius: "4px",
                cursor: "pointer"
              }}
            >
              {config.buttonText}
            </button>
          )}
        </div>
      );

    case "text":
      return (
        <div 
          style={{ 
            backgroundColor: config.backgroundColor || "#ffffff", 
            padding: config.padding || "20px",
            color: config.textColor || "#333"
          }}
          dangerouslySetInnerHTML={{ __html: config.content || "<p>Text content</p>" }}
        />
      );

    case "two-column":
      const ratio = config.columnRatio || "50-50";
      const [left, right] = ratio.split("-");
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "20px" }}>
          <div style={{ display: "flex", gap: "20px" }}>
            <div style={{ flex: left }} dangerouslySetInnerHTML={{ __html: config.leftContent || "<p>Left</p>" }} />
            <div style={{ flex: right }} dangerouslySetInnerHTML={{ __html: config.rightContent || "<p>Right</p>" }} />
          </div>
        </div>
      );

    case "product-grid":
      const products = (config.productIds || []).map((pid: string) => 
        dummyProducts.find(p => p.id === pid)
      ).filter(Boolean);
      const cols = config.columns || 2;
      
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "20px" }}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: "20px" }}>
            {products.map((product: any) => (
              <div key={product.id} style={{ textAlign: "center" }}>
                <img src={product.imageUrl} alt={product.name} style={{ maxWidth: "100%", height: "auto" }} />
                <p style={{ fontWeight: "bold", margin: "10px 0 5px" }}>{product.name}</p>
                {config.showDescription && (
                  <p style={{ fontSize: "14px", color: "#666", margin: "0 0 5px" }}>{product.description}</p>
                )}
                {config.showPrice && (
                  <p style={{ fontWeight: "bold", margin: "0 0 10px" }}>{product.price} {product.currency}</p>
                )}
                {config.buttonText && (
                  <button style={{ backgroundColor: "#1E3A5F", color: "#fff", padding: "8px 16px", border: "none", borderRadius: "4px" }}>
                    {config.buttonText}
                  </button>
                )}
              </div>
            ))}
            {products.length === 0 && (
              <div style={{ gridColumn: `span ${cols}`, textAlign: "center", color: "#999", padding: "40px" }}>
                No products selected
              </div>
            )}
          </div>
        </div>
      );

    case "footer":
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#f5f5f5", padding: "20px", textAlign: "center", fontSize: "12px", color: config.textColor || "#666" }}>
          {config.companyName && <p style={{ fontWeight: "bold", margin: "0 0 10px" }}>{config.companyName}</p>}
          {config.address && <p style={{ margin: "0 0 10px" }}>{config.address}</p>}
          {config.unsubscribeText && (
            <p style={{ margin: 0 }}>
              <a href="#" style={{ color: "#999" }}>{config.unsubscribeText}</a>
            </p>
          )}
        </div>
      );

    case "spacer":
      return <div style={{ height: config.height || "30px", backgroundColor: config.backgroundColor || "#ffffff" }} />;

    case "button":
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "20px", textAlign: config.alignment || "center" }}>
          <button style={{ 
            backgroundColor: config.buttonColor || "#1E3A5F", 
            color: config.textColor || "#fff", 
            padding: "14px 28px", 
            border: "none", 
            borderRadius: config.borderRadius || "4px",
            fontWeight: "bold"
          }}>
            {config.text || "Button"}
          </button>
        </div>
      );

    case "image":
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "20px", textAlign: config.alignment || "center" }}>
          <img 
            src={config.imageUrl || "https://placehold.co/600x300/e5e7eb/9ca3af?text=Image"} 
            alt={config.imageAlt || ""} 
            style={{ maxWidth: config.width || "100%", height: "auto" }}
          />
        </div>
      );

    default:
      return <div style={{ padding: "20px", textAlign: "center", color: "#999" }}>Unknown module type</div>;
  }
}
