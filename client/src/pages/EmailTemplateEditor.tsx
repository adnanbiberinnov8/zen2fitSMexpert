import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { 
  ArrowLeft,
  Plus, 
  Trash2,
  Eye,
  Save,
  GripVertical,
  Layout,
  Type,
  Columns,
  Grid3X3,
  Image,
  Square,
  MousePointer,
  X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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

function SortableModulePreview({ 
  instance, 
  onRemove,
  onConfigChange,
  isSelected,
  onSelect
}: { 
  instance: ModuleInstance;
  onRemove: () => void;
  onConfigChange: (config: Record<string, any>) => void;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: instance.instanceId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative group ${isSelected ? 'ring-2 ring-blue-500' : ''}`}
      onClick={onSelect}
    >
      <div 
        className="absolute left-0 top-0 bottom-0 w-8 bg-gray-800/80 flex flex-col items-center justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity cursor-grab z-10"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-5 w-5 text-white" />
      </div>
      <div className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 transition-opacity z-10 flex gap-1">
        <Button 
          size="icon" 
          variant="destructive" 
          className="h-7 w-7"
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <WYSIWYGModulePreview 
        instance={instance} 
        onConfigChange={onConfigChange}
      />
    </div>
  );
}

function WYSIWYGModulePreview({ 
  instance, 
  onConfigChange 
}: { 
  instance: ModuleInstance;
  onConfigChange: (config: Record<string, any>) => void;
}) {
  const config = { ...instance.module.config, ...instance.config };
  const type = instance.module.type;

  const handleTextEdit = (field: string, value: string) => {
    onConfigChange({ ...instance.config, [field]: value });
  };

  const handleImageEdit = (field: string) => {
    const url = prompt("Enter image URL:", config[field] || "");
    if (url !== null) {
      onConfigChange({ ...instance.config, [field]: url });
    }
  };

  switch (type) {
    case "hero":
      return (
        <div 
          style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "40px 20px", textAlign: "center" }}
          className="min-h-[200px]"
        >
          <div 
            onClick={(e) => { e.stopPropagation(); handleImageEdit("imageUrl"); }}
            className="cursor-pointer hover:opacity-80 transition-opacity mb-4"
          >
            {config.imageUrl ? (
              <img src={config.imageUrl} alt="" style={{ maxWidth: "100%", maxHeight: "200px", margin: "0 auto" }} />
            ) : (
              <div className="bg-gray-200 h-32 flex items-center justify-center text-gray-500 rounded mx-auto max-w-md">
                <Image className="h-8 w-8 mr-2" /> Click to add image
              </div>
            )}
          </div>
          <h1 
            contentEditable
            suppressContentEditableWarning
            onBlur={(e) => handleTextEdit("headline", e.currentTarget.textContent || "")}
            style={{ color: config.textColor || "#333", fontSize: "28px", margin: "0 0 10px", outline: "none" }}
            className="hover:bg-blue-50 focus:bg-blue-100 rounded px-2 py-1"
          >
            {config.headline || "Click to edit headline"}
          </h1>
          <p 
            contentEditable
            suppressContentEditableWarning
            onBlur={(e) => handleTextEdit("subheadline", e.currentTarget.textContent || "")}
            style={{ color: config.textColor || "#666", fontSize: "16px", margin: "0 0 20px", outline: "none" }}
            className="hover:bg-blue-50 focus:bg-blue-100 rounded px-2 py-1"
          >
            {config.subheadline || "Click to edit subheadline"}
          </p>
          <button 
            contentEditable
            suppressContentEditableWarning
            onBlur={(e) => handleTextEdit("buttonText", e.currentTarget.textContent || "")}
            style={{ 
              backgroundColor: config.buttonColor || "#1E3A5F", 
              color: "#fff", 
              padding: "12px 24px", 
              border: "none", 
              borderRadius: "4px",
              cursor: "text",
              outline: "none"
            }}
            className="hover:ring-2 hover:ring-blue-300"
          >
            {config.buttonText || "Button Text"}
          </button>
        </div>
      );

    case "text":
      return (
        <div 
          style={{ 
            backgroundColor: config.backgroundColor || "#ffffff", 
            padding: config.padding || "20px",
            color: config.textColor || "#333",
            minHeight: "80px"
          }}
        >
          <div
            contentEditable
            suppressContentEditableWarning
            onBlur={(e) => handleTextEdit("content", e.currentTarget.innerHTML)}
            dangerouslySetInnerHTML={{ __html: config.content || "<p>Click to edit text content...</p>" }}
            className="hover:bg-blue-50 focus:bg-blue-100 rounded p-2 outline-none min-h-[40px]"
            style={{ lineHeight: config.lineHeight || "1.6" }}
          />
        </div>
      );

    case "two-column":
      const ratio = config.columnRatio || "50-50";
      const [left, right] = ratio.split("-");
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "20px" }}>
          <div style={{ display: "flex", gap: config.gap || "20px" }}>
            <div 
              style={{ flex: left }}
              contentEditable
              suppressContentEditableWarning
              onBlur={(e) => handleTextEdit("leftContent", e.currentTarget.innerHTML)}
              dangerouslySetInnerHTML={{ __html: config.leftContent || "<p>Left column - click to edit</p>" }}
              className="hover:bg-blue-50 focus:bg-blue-100 rounded p-2 outline-none min-h-[60px]"
            />
            <div 
              style={{ flex: right }}
              contentEditable
              suppressContentEditableWarning
              onBlur={(e) => handleTextEdit("rightContent", e.currentTarget.innerHTML)}
              dangerouslySetInnerHTML={{ __html: config.rightContent || "<p>Right column - click to edit</p>" }}
              className="hover:bg-blue-50 focus:bg-blue-100 rounded p-2 outline-none min-h-[60px]"
            />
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
            {products.length > 0 ? products.map((product: any) => (
              <div key={product.id} style={{ textAlign: "center" }}>
                <img src={product.imageUrl} alt={product.name} style={{ maxWidth: "100%", height: "auto", borderRadius: "4px" }} />
                <p style={{ fontWeight: "bold", margin: "10px 0 5px" }}>{product.name}</p>
                {config.showDescription !== false && (
                  <p style={{ fontSize: "14px", color: "#666", margin: "0 0 5px" }}>{product.description}</p>
                )}
                {config.showPrice !== false && (
                  <p style={{ fontWeight: "bold", margin: "0 0 10px" }}>{product.price} {product.currency}</p>
                )}
                {config.buttonText && (
                  <button style={{ backgroundColor: "#1E3A5F", color: "#fff", padding: "8px 16px", border: "none", borderRadius: "4px" }}>
                    {config.buttonText}
                  </button>
                )}
              </div>
            )) : (
              <div 
                style={{ gridColumn: `span ${cols}`, textAlign: "center", color: "#999", padding: "40px", border: "2px dashed #ccc", borderRadius: "8px" }}
                className="cursor-pointer hover:border-blue-400 hover:bg-blue-50"
              >
                <Grid3X3 className="h-8 w-8 mx-auto mb-2 text-gray-400" />
                <p>Select products in the settings panel</p>
              </div>
            )}
          </div>
        </div>
      );

    case "footer":
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#f5f5f5", padding: "20px", textAlign: "center", fontSize: "12px", color: config.textColor || "#666" }}>
          <p 
            contentEditable
            suppressContentEditableWarning
            onBlur={(e) => handleTextEdit("companyName", e.currentTarget.textContent || "")}
            style={{ fontWeight: "bold", margin: "0 0 10px", outline: "none" }}
            className="hover:bg-blue-50 focus:bg-blue-100 rounded px-2 py-1 inline-block"
          >
            {config.companyName || "Company Name"}
          </p>
          <p 
            contentEditable
            suppressContentEditableWarning
            onBlur={(e) => handleTextEdit("address", e.currentTarget.textContent || "")}
            style={{ margin: "0 0 10px", outline: "none" }}
            className="hover:bg-blue-50 focus:bg-blue-100 rounded px-2 py-1"
          >
            {config.address || "123 Street, City, Country"}
          </p>
          <p style={{ margin: 0 }}>
            <a 
              contentEditable
              suppressContentEditableWarning
              onBlur={(e) => handleTextEdit("unsubscribeText", e.currentTarget.textContent || "")}
              style={{ color: "#999", outline: "none" }}
              className="hover:bg-blue-50 focus:bg-blue-100 rounded px-2 py-1"
            >
              {config.unsubscribeText || "Unsubscribe"}
            </a>
          </p>
        </div>
      );

    case "spacer":
      return (
        <div 
          style={{ 
            height: config.height || "30px", 
            backgroundColor: config.backgroundColor || "#ffffff",
            position: "relative"
          }}
          className="group"
        >
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <span className="text-xs text-gray-400 bg-white px-2 py-1 rounded shadow">
              Spacer: {config.height || "30px"}
            </span>
          </div>
        </div>
      );

    case "button":
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "20px", textAlign: config.alignment || "center" }}>
          <button 
            contentEditable
            suppressContentEditableWarning
            onBlur={(e) => handleTextEdit("text", e.currentTarget.textContent || "")}
            style={{ 
              backgroundColor: config.buttonColor || "#1E3A5F", 
              color: config.textColor || "#fff", 
              padding: "14px 28px", 
              border: "none", 
              borderRadius: config.borderRadius || "4px",
              fontWeight: "bold",
              cursor: "text",
              outline: "none"
            }}
            className="hover:ring-2 hover:ring-blue-300"
          >
            {config.text || "Button"}
          </button>
        </div>
      );

    case "image":
      return (
        <div 
          style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "20px", textAlign: config.alignment || "center" }}
          onClick={(e) => { e.stopPropagation(); handleImageEdit("imageUrl"); }}
          className="cursor-pointer"
        >
          {config.imageUrl ? (
            <img 
              src={config.imageUrl} 
              alt={config.imageAlt || ""} 
              style={{ maxWidth: config.width || "100%", height: "auto", margin: "0 auto" }}
              className="hover:opacity-80 transition-opacity"
            />
          ) : (
            <div className="bg-gray-200 h-40 flex items-center justify-center text-gray-500 rounded max-w-md mx-auto hover:bg-gray-300 transition-colors">
              <Image className="h-8 w-8 mr-2" /> Click to add image
            </div>
          )}
        </div>
      );

    default:
      return <div style={{ padding: "20px", textAlign: "center", color: "#999" }}>Unknown module type</div>;
  }
}

function ModuleSettingsPanel({ 
  instance, 
  onUpdate,
  onClose
}: { 
  instance: ModuleInstance; 
  onUpdate: (config: Record<string, any>) => void;
  onClose: () => void;
}) {
  const config = { ...instance.module.config, ...instance.config };
  const moduleType = instance.module.type;

  const updateField = (key: string, value: any) => {
    onUpdate({ ...instance.config, [key]: value });
  };

  return (
    <div className="w-80 bg-white border-l shadow-lg overflow-y-auto">
      <div className="p-4 border-b flex items-center justify-between sticky top-0 bg-white z-10">
        <h3 className="font-semibold">{moduleTypeLabels[moduleType]} Settings</h3>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="p-4 space-y-4">
        <div>
          <Label>Background Color</Label>
          <div className="flex gap-2">
            <Input
              type="color"
              value={config.backgroundColor || "#ffffff"}
              onChange={(e) => updateField("backgroundColor", e.target.value)}
              className="w-12 h-10 p-1"
            />
            <Input
              value={config.backgroundColor || "#ffffff"}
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
                value={config.textColor || "#333333"}
                onChange={(e) => updateField("textColor", e.target.value)}
                className="w-12 h-10 p-1"
              />
              <Input
                value={config.textColor || "#333333"}
                onChange={(e) => updateField("textColor", e.target.value)}
                className="flex-1"
              />
            </div>
          </div>
        )}

        {moduleType === "hero" && (
          <>
            <div>
              <Label>Button Color</Label>
              <div className="flex gap-2">
                <Input
                  type="color"
                  value={config.buttonColor || "#1E3A5F"}
                  onChange={(e) => updateField("buttonColor", e.target.value)}
                  className="w-12 h-10 p-1"
                />
                <Input
                  value={config.buttonColor || "#1E3A5F"}
                  onChange={(e) => updateField("buttonColor", e.target.value)}
                  className="flex-1"
                />
              </div>
            </div>
            <div>
              <Label>Button URL</Label>
              <Input
                value={config.buttonUrl || ""}
                onChange={(e) => updateField("buttonUrl", e.target.value)}
                placeholder="https://..."
              />
            </div>
          </>
        )}

        {moduleType === "two-column" && (
          <div>
            <Label>Column Ratio</Label>
            <Select
              value={config.columnRatio || "50-50"}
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
        )}

        {moduleType === "product-grid" && (
          <>
            <div>
              <Label>Columns</Label>
              <Select
                value={String(config.columns || 2)}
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
                checked={config.showPrice !== false}
                onCheckedChange={(v) => updateField("showPrice", v)}
              />
              <Label>Show Price</Label>
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox
                checked={config.showDescription !== false}
                onCheckedChange={(v) => updateField("showDescription", v)}
              />
              <Label>Show Description</Label>
            </div>
            <div>
              <Label>Button Text</Label>
              <Input
                value={config.buttonText || ""}
                onChange={(e) => updateField("buttonText", e.target.value)}
                placeholder="View Product"
              />
            </div>
            <div>
              <Label>Select Products</Label>
              <div className="space-y-2 mt-2 max-h-48 overflow-y-auto border rounded p-2">
                {dummyProducts.map((product) => (
                  <div key={product.id} className="flex items-center space-x-2">
                    <Checkbox
                      checked={(config.productIds || []).includes(product.id)}
                      onCheckedChange={(checked) => {
                        const currentIds = config.productIds || [];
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

        {moduleType === "spacer" && (
          <div>
            <Label>Height</Label>
            <Select
              value={config.height || "30px"}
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
                <SelectItem value="100px">100px</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {moduleType === "button" && (
          <>
            <div>
              <Label>Button Color</Label>
              <div className="flex gap-2">
                <Input
                  type="color"
                  value={config.buttonColor || "#1E3A5F"}
                  onChange={(e) => updateField("buttonColor", e.target.value)}
                  className="w-12 h-10 p-1"
                />
                <Input
                  value={config.buttonColor || "#1E3A5F"}
                  onChange={(e) => updateField("buttonColor", e.target.value)}
                  className="flex-1"
                />
              </div>
            </div>
            <div>
              <Label>URL</Label>
              <Input
                value={config.url || ""}
                onChange={(e) => updateField("url", e.target.value)}
                placeholder="https://..."
              />
            </div>
            <div>
              <Label>Alignment</Label>
              <Select
                value={config.alignment || "center"}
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
            <div>
              <Label>Border Radius</Label>
              <Select
                value={config.borderRadius || "4px"}
                onValueChange={(v) => updateField("borderRadius", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0px">None</SelectItem>
                  <SelectItem value="4px">Small</SelectItem>
                  <SelectItem value="8px">Medium</SelectItem>
                  <SelectItem value="20px">Rounded</SelectItem>
                  <SelectItem value="50px">Pill</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </>
        )}

        {moduleType === "image" && (
          <>
            <div>
              <Label>Width</Label>
              <Select
                value={config.width || "100%"}
                onValueChange={(v) => updateField("width", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="100%">Full Width</SelectItem>
                  <SelectItem value="75%">75%</SelectItem>
                  <SelectItem value="50%">50%</SelectItem>
                  <SelectItem value="300px">300px</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Alignment</Label>
              <Select
                value={config.alignment || "center"}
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
            <div>
              <Label>Link URL (optional)</Label>
              <Input
                value={config.linkUrl || ""}
                onChange={(e) => updateField("linkUrl", e.target.value)}
                placeholder="https://..."
              />
            </div>
            <div>
              <Label>Alt Text</Label>
              <Input
                value={config.imageAlt || ""}
                onChange={(e) => updateField("imageAlt", e.target.value)}
                placeholder="Image description"
              />
            </div>
          </>
        )}
      </div>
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
  const [modules, setModules] = useState<ModuleInstance[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [addModuleOpen, setAddModuleOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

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

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (over && active.id !== over.id) {
      setModules((items) => {
        const oldIndex = items.findIndex((i) => i.instanceId === active.id);
        const newIndex = items.findIndex((i) => i.instanceId === over.id);
        setHasChanges(true);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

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
    if (selectedModuleId === instanceId) {
      setSelectedModuleId(null);
    }
  };

  const updateModuleConfig = (instanceId: string, config: Record<string, any>) => {
    setModules(modules.map(m => 
      m.instanceId === instanceId ? { ...m, config } : m
    ));
    setHasChanges(true);
  };

  const selectedInstance = modules.find(m => m.instanceId === selectedModuleId);
  const activeInstance = modules.find(m => m.instanceId === activeId);

  if (templateLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1E3A5F]"></div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-gray-100">
      <div className="border-b bg-white p-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => navigate("/email-builder")}>
            <ArrowLeft className="h-4 w-4 mr-2" /> Back
          </Button>
          <Input
            value={name}
            onChange={(e) => { setName(e.target.value); setHasChanges(true); }}
            className="text-lg font-semibold border-0 bg-transparent p-0 h-auto focus-visible:ring-0 w-64"
            placeholder="Template name"
          />
          {hasChanges && (
            <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Unsaved</Badge>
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
        <div className="w-64 bg-white border-r p-4 overflow-y-auto">
          <div className="space-y-4 mb-6">
            <div>
              <Label className="text-xs font-medium text-gray-500">Subject Line</Label>
              <Input
                value={subject}
                onChange={(e) => { setSubject(e.target.value); setHasChanges(true); }}
                placeholder="Email subject"
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-xs font-medium text-gray-500">Preheader</Label>
              <Input
                value={preheader}
                onChange={(e) => { setPreheader(e.target.value); setHasChanges(true); }}
                placeholder="Preview text"
                className="mt-1"
              />
            </div>
          </div>

          <div className="mb-3">
            <Button className="w-full" onClick={() => setAddModuleOpen(true)}>
              <Plus className="h-4 w-4 mr-2" /> Add Module
            </Button>
          </div>

          <div className="space-y-2">
            {modules.map((instance) => {
              const Icon = moduleTypeIcons[instance.module.type] || Square;
              return (
                <Card 
                  key={instance.instanceId}
                  className={`cursor-pointer transition-all ${selectedModuleId === instance.instanceId ? 'ring-2 ring-blue-500 bg-blue-50' : 'hover:bg-gray-50'}`}
                  onClick={() => setSelectedModuleId(instance.instanceId)}
                >
                  <CardContent className="p-2 flex items-center gap-2">
                    <div className="p-1.5 rounded bg-gray-100">
                      <Icon className="h-3 w-3 text-gray-600" />
                    </div>
                    <span className="text-sm truncate flex-1">{instance.module.name}</span>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        <div className="flex-1 p-6 overflow-y-auto">
          <div className="max-w-2xl mx-auto">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={modules.map(m => m.instanceId)}
                strategy={verticalListSortingStrategy}
              >
                <div className="bg-white shadow-xl rounded-lg overflow-hidden min-h-[400px]">
                  {modules.length === 0 ? (
                    <div 
                      className="p-12 text-center text-gray-400 border-2 border-dashed border-gray-200 m-4 rounded-lg cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
                      onClick={() => setAddModuleOpen(true)}
                    >
                      <Plus className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                      <p className="text-lg font-medium">Click to add your first module</p>
                      <p className="text-sm mt-1">Drag modules to reorder them</p>
                    </div>
                  ) : (
                    modules.map((instance) => (
                      <SortableModulePreview
                        key={instance.instanceId}
                        instance={instance}
                        onRemove={() => removeModule(instance.instanceId)}
                        onConfigChange={(config) => updateModuleConfig(instance.instanceId, config)}
                        isSelected={selectedModuleId === instance.instanceId}
                        onSelect={() => setSelectedModuleId(instance.instanceId)}
                      />
                    ))
                  )}
                </div>
              </SortableContext>
              
              <DragOverlay>
                {activeInstance ? (
                  <div className="bg-white shadow-2xl rounded-lg opacity-90">
                    <WYSIWYGModulePreview 
                      instance={activeInstance} 
                      onConfigChange={() => {}}
                    />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>
        </div>

        {selectedInstance && (
          <ModuleSettingsPanel
            instance={selectedInstance}
            onUpdate={(config) => updateModuleConfig(selectedInstance.instanceId, config)}
            onClose={() => setSelectedModuleId(null)}
          />
        )}
      </div>

      <Dialog open={addModuleOpen} onOpenChange={setAddModuleOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add Module</DialogTitle>
            <DialogDescription>Select a module to add to your email</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 max-h-96 overflow-y-auto">
            {availableModules.map((module) => {
              const Icon = moduleTypeIcons[module.type] || Square;
              return (
                <Card
                  key={module._id}
                  className="cursor-pointer hover:shadow-md hover:border-blue-300 transition-all"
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
