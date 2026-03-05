import { useState, useEffect, useRef } from "react";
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
  X,
  Check,
  Edit2,
  Upload,
  Link,
  Loader2,
  Settings,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Monitor,
  Smartphone,
  Globe,
  Languages,
  Sparkles,
  Lock,
  Unlink,
  Link2,
  Minus,
  Clock
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { nanoid } from "nanoid";
import ImagePicker from "@/components/ImagePicker";
import { 
  EmailModule, 
  EmailTemplate, 
  EmailTemplateModule,
  ModuleType, 
  dummyProducts,
  UtmConfig,
  LinkUtmConfig,
  UtmParameter,
  PIMProduct,
  productGridStyles,
  SupportedLanguage,
  supportedLanguages,
  languageLabels,
  LanguageContent,
  LanguageVersion,
  isReusableModuleType,
  reusableModuleTypes
} from "../../../shared/email-builder-schema";

const moduleTypeIcons: Record<ModuleType, any> = {
  hero: Layout,
  text: Type,
  "two-column": Columns,
  "products": Grid3X3,
  header: Layout,
  footer: Square,
  spacer: Square,
  button: MousePointer,
  image: Image,
  countdown: Clock,
};

const moduleTypeLabels: Record<ModuleType, string> = {
  hero: "Hero Banner",
  text: "Text Block",
  "two-column": "Two Column",
  "products": "Products",
  header: "Header",
  footer: "Footer",
  spacer: "Spacer",
  button: "Button",
  image: "Image",
  countdown: "Countdown Timer",
};

interface ModuleInstance extends EmailTemplateModule {
  module: EmailModule;
}

interface ImageSettings {
  imageUrl: string;
  width: number;
  widthUnit: "%" | "px";
  alignment: "left" | "center" | "right";
  altText: string;
  linkUrl: string;
}

function InlineImageEditor({ 
  imageUrl, 
  width = 100,
  widthUnit = "%",
  alignment = "center",
  altText = "",
  linkUrl = "",
  onSave,
  onSettingsChange,
  placeholder = "Click to add image"
}: { 
  imageUrl: string;
  width?: number;
  widthUnit?: "%" | "px";
  alignment?: "left" | "center" | "right";
  altText?: string;
  linkUrl?: string;
  onSave: (url: string) => void;
  onSettingsChange?: (settings: Partial<ImageSettings>) => void;
  placeholder?: string;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [url, setUrl] = useState(imageUrl);
  const [activeTab, setActiveTab] = useState<string>("library");
  const [localWidth, setLocalWidth] = useState(width);
  const [localWidthUnit, setLocalWidthUnit] = useState<"%" | "px">(widthUnit);
  const [localAlignment, setLocalAlignment] = useState<"left" | "center" | "right">(alignment);
  const [localAltText, setLocalAltText] = useState(altText);
  const [localLinkUrl, setLocalLinkUrl] = useState(linkUrl);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const uploadFile = async (file: File) => {
    setIsUploading(true);
    setProgress(10);
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      setProgress(50);
      
      const response = await fetch('/api/email-builder/images/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          data: dataUrl,
          mimeType: file.type
        })
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Upload failed');
      }
      
      setProgress(100);
      const result = await response.json();
      setUrl(result.url);
      onSave(result.url);
      setIsEditing(false);
      toast({ title: "Image uploaded successfully" });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setIsUploading(false);
      setProgress(0);
    }
  };

  useEffect(() => {
    setUrl(imageUrl);
  }, [imageUrl]);

  useEffect(() => {
    setLocalWidth(width);
    setLocalWidthUnit(widthUnit);
    setLocalAlignment(alignment);
    setLocalAltText(altText);
    setLocalLinkUrl(linkUrl);
  }, [width, widthUnit, alignment, altText, linkUrl]);

  useEffect(() => {
    if (isEditing && inputRef.current && activeTab === "url") {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing, activeTab]);

  const handleSave = () => {
    onSave(url);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setUrl(imageUrl);
    setIsEditing(false);
  };

  const handleSettingsSave = () => {
    if (onSettingsChange) {
      onSettingsChange({
        width: localWidth,
        widthUnit: localWidthUnit,
        alignment: localAlignment,
        altText: localAltText,
        linkUrl: localLinkUrl,
      });
    }
    setShowSettings(false);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await uploadFile(file);
    }
  };

  const getJustifyClass = () => {
    switch (localAlignment) {
      case "left": return "justify-start";
      case "right": return "justify-end";
      default: return "justify-center";
    }
  };

  const getImageStyle = (): React.CSSProperties => {
    return {
      width: `${localWidth}${localWidthUnit}`,
      maxWidth: "100%",
      height: "auto",
    };
  };

  if (showSettings && imageUrl) {
    return (
      <div className="bg-white border-2 border-blue-500 rounded-lg p-4 shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="text-sm font-medium mb-3">Image Settings</div>
        
        <div className="space-y-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">Width</label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                value={localWidth}
                onChange={(e) => setLocalWidth(Math.max(1, Math.min(localWidthUnit === "%" ? 100 : 1200, parseInt(e.target.value) || 0)))}
                className="w-20"
                min={1}
                max={localWidthUnit === "%" ? 100 : 1200}
              />
              <Select value={localWidthUnit} onValueChange={(v: "%" | "px") => setLocalWidthUnit(v)}>
                <SelectTrigger className="w-20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="%">%</SelectItem>
                  <SelectItem value="px">px</SelectItem>
                </SelectContent>
              </Select>
              <input
                type="range"
                value={localWidth}
                onChange={(e) => setLocalWidth(parseInt(e.target.value))}
                min={1}
                max={localWidthUnit === "%" ? 100 : 1200}
                className="flex-1"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-1">Alignment</label>
            <div className="flex gap-1">
              <Button
                size="sm"
                variant={localAlignment === "left" ? "default" : "outline"}
                onClick={() => setLocalAlignment("left")}
                className="flex-1"
              >
                <AlignLeft className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                variant={localAlignment === "center" ? "default" : "outline"}
                onClick={() => setLocalAlignment("center")}
                className="flex-1"
              >
                <AlignCenter className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                variant={localAlignment === "right" ? "default" : "outline"}
                onClick={() => setLocalAlignment("right")}
                className="flex-1"
              >
                <AlignRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-1">Alt Text</label>
            <Input
              value={localAltText}
              onChange={(e) => setLocalAltText(e.target.value)}
              placeholder="Describe the image..."
            />
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-1">Link URL (optional)</label>
            <Input
              value={localLinkUrl}
              onChange={(e) => setLocalLinkUrl(e.target.value)}
              placeholder="https://example.com"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <div className={`flex-1 flex ${getJustifyClass()}`}>
              <img src={imageUrl} alt="Preview" style={getImageStyle()} className="max-h-32 rounded" />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowSettings(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSettingsSave}>
              Apply
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (isEditing) {
    return (
      <>
        <div className="bg-white border-2 border-blue-500 rounded-lg p-4 shadow-lg" onClick={(e) => e.stopPropagation()}>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-2 mb-3">
              <TabsTrigger value="library" className="flex items-center gap-1">
                <Image className="h-4 w-4" /> Library
              </TabsTrigger>
              <TabsTrigger value="url" className="flex items-center gap-1">
                <Link className="h-4 w-4" /> URL
              </TabsTrigger>
            </TabsList>
            
            <TabsContent value="library" className="mt-0">
              <div className="space-y-3">
                <Button 
                  variant="outline" 
                  className="w-full h-16 border-dashed"
                  onClick={() => setShowImagePicker(true)}
                >
                  <div className="flex flex-col items-center gap-1">
                    <Image className="h-5 w-5" />
                    <span className="text-sm">Choose from Image Library</span>
                  </div>
                </Button>
                <div className="flex justify-end">
                  <Button size="sm" variant="outline" onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              </div>
            </TabsContent>
            
            <TabsContent value="url" className="mt-0">
              <div className="flex items-center gap-2">
                <Input
                  ref={inputRef}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/image.jpg"
                  className="flex-1"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSave();
                    if (e.key === 'Escape') handleCancel();
                  }}
                />
                <Button size="icon" variant="default" className="h-8 w-8" onClick={handleSave}>
                  <Check className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="outline" className="h-8 w-8" onClick={handleCancel}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </TabsContent>
          </Tabs>
          
          {url && activeTab === "url" && (
            <>
              <div className="mt-2 text-xs text-gray-500">Preview:</div>
              <img src={url} alt="Preview" className="mt-1 max-h-24 rounded" onError={(e) => (e.currentTarget.style.display = 'none')} />
            </>
          )}
        </div>
        
        <ImagePicker
          open={showImagePicker}
          onOpenChange={setShowImagePicker}
          currentImageUrl={imageUrl}
          onSelect={(image) => {
            setUrl(image.url);
            onSave(image.url);
            setIsEditing(false);
            if (onSettingsChange && image.alt) {
              onSettingsChange({ altText: image.alt });
            }
          }}
        />
      </>
    );
  }

  const alignmentFlexClass = alignment === "left" ? "justify-start" : alignment === "right" ? "justify-end" : "justify-center";

  return (
    <div className={`flex ${alignmentFlexClass}`}>
      <div 
        onClick={(e) => { e.stopPropagation(); setIsEditing(true); }}
        className="cursor-pointer relative group/img inline-block"
        style={{ width: imageUrl ? `${width}${widthUnit}` : undefined, maxWidth: "100%" }}
      >
        {imageUrl ? (
          <div className="relative">
            <img 
              src={imageUrl} 
              alt={altText} 
              style={{ width: "100%", height: "auto" }} 
            />
            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center gap-2">
              <Button
                size="icon"
                variant="secondary"
                className="h-8 w-8"
                onClick={(e) => { e.stopPropagation(); setIsEditing(true); }}
              >
                <Edit2 className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="secondary"
                className="h-8 w-8"
                onClick={(e) => { e.stopPropagation(); setShowSettings(true); }}
              >
                <Settings className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="bg-gray-200 h-32 flex items-center justify-center text-gray-500 rounded mx-auto max-w-md hover:bg-gray-300 transition-colors w-full">
            <Image className="h-8 w-8 mr-2" /> {placeholder}
          </div>
        )}
      </div>
    </div>
  );
}

function EditableText({
  value,
  onChange,
  style,
  className,
  tag: Tag = 'p',
  placeholder = "Click to edit"
}: {
  value: string;
  onChange: (value: string) => void;
  style?: React.CSSProperties;
  className?: string;
  tag?: 'h1' | 'p' | 'span' | 'div';
  placeholder?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const initialValueRef = useRef(value);

  useEffect(() => {
    if (ref.current && ref.current.textContent !== value) {
      const isFocused = document.activeElement === ref.current;
      if (!isFocused) {
        ref.current.textContent = value || placeholder;
      }
    }
  }, [value, placeholder]);

  useEffect(() => {
    if (ref.current) {
      ref.current.textContent = initialValueRef.current || placeholder;
    }
  }, [placeholder]);

  const handleInput = (e: React.FormEvent<HTMLElement>) => {
    const newValue = e.currentTarget.textContent || "";
    onChange(newValue);
  };

  const handleBlur = () => {
    if (ref.current && !ref.current.textContent?.trim()) {
      ref.current.textContent = placeholder;
    }
  };

  const handleFocus = () => {
    if (ref.current && ref.current.textContent === placeholder) {
      ref.current.textContent = "";
    }
  };

  return (
    <Tag
      ref={ref as any}
      contentEditable
      suppressContentEditableWarning
      onInput={handleInput}
      onBlur={handleBlur}
      onFocus={handleFocus}
      style={{ ...style, outline: "none" }}
      className={`hover:bg-blue-50 focus:bg-blue-100 rounded px-2 py-1 ${className || ""}`}
    />
  );
}

const FONT_FAMILIES = [
  { value: "TTNormsProRegular, Arial, sans-serif", label: "TT Norms Pro Regular" },
  { value: "TTNormsProMedium, Arial, sans-serif", label: "TT Norms Pro Medium" },
  { value: "TTNormsProBold, Arial, sans-serif", label: "TT Norms Pro Bold" },
];

function FontFamilySelect({
  value,
  onChange,
  label
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  label?: string;
}) {
  return (
    <div>
      {label && <Label className="text-xs">{label}</Label>}
      <Select
        value={value || "TTNormsProRegular, Arial, sans-serif"}
        onValueChange={onChange}
      >
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {FONT_FAMILIES.map((font) => (
            <SelectItem key={font.value} value={font.value}>
              {font.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ColorPickerWithTransparent({
  value,
  onChange,
  label,
  defaultColor = "#ffffff"
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  label?: string;
  defaultColor?: string;
}) {
  const isTransparent = value === "transparent";
  const colorValue = isTransparent ? defaultColor : (value || defaultColor);
  
  return (
    <div>
      {label && <Label>{label}</Label>}
      <div className="flex gap-2 items-center">
        <input
          type="color"
          value={colorValue}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-14 rounded border cursor-pointer"
          disabled={isTransparent}
          style={{ opacity: isTransparent ? 0.5 : 1 }}
        />
        <Input
          value={isTransparent ? "transparent" : (value || defaultColor)}
          onChange={(e) => onChange(e.target.value)}
          placeholder={defaultColor}
          className="flex-1"
          disabled={isTransparent}
        />
        <div className="flex items-center gap-1">
          <input
            type="checkbox"
            id={`transparent-${label}`}
            checked={isTransparent}
            onChange={(e) => onChange(e.target.checked ? "transparent" : defaultColor)}
            className="h-4 w-4"
          />
          <Label htmlFor={`transparent-${label}`} className="text-xs whitespace-nowrap">Transparent</Label>
        </div>
      </div>
    </div>
  );
}

function EditableHtml({
  value,
  onChange,
  style,
  className,
  placeholder = "<p>Click to edit...</p>"
}: {
  value: string;
  onChange: (value: string) => void;
  style?: React.CSSProperties;
  className?: string;
  placeholder?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const initialValueRef = useRef(value);

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== value) {
      const isFocused = document.activeElement === ref.current;
      if (!isFocused) {
        ref.current.innerHTML = value || placeholder;
      }
    }
  }, [value, placeholder]);

  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = initialValueRef.current || placeholder;
    }
  }, [placeholder]);

  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
    const newValue = e.currentTarget.innerHTML;
    onChange(newValue);
  };

  const handleBlur = () => {
    if (ref.current && !ref.current.innerHTML?.trim()) {
      ref.current.innerHTML = placeholder;
    }
  };

  const handleFocus = () => {
    if (ref.current && ref.current.innerHTML === placeholder) {
      ref.current.innerHTML = "";
    }
  };

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      onInput={handleInput}
      onBlur={handleBlur}
      onFocus={handleFocus}
      style={{ ...style, outline: "none" }}
      className={`hover:bg-blue-50 focus:bg-blue-100 rounded p-2 min-h-[40px] ${className || ""}`}
    />
  );
}

function SortableModulePreview({ 
  instance, 
  onRemove,
  onConfigChange,
  isSelected,
  onSelect,
  selectedLanguage,
  onLanguageUpdate,
  necigBaseUrl
}: { 
  instance: ModuleInstance;
  onRemove: () => void;
  onConfigChange: (config: Record<string, any>) => void;
  isSelected: boolean;
  onSelect: () => void;
  selectedLanguage: SupportedLanguage;
  onLanguageUpdate?: (moduleId: string, language: SupportedLanguage, htmlTemplate: string) => void;
  necigBaseUrl?: string;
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

  const isReusable = isReusableModuleType(instance.module.type);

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
      {/* Lock indicator for reusable modules */}
      {isReusable && (
        <div className="absolute left-10 top-2 z-10 flex items-center gap-1 bg-amber-100 text-amber-700 text-xs px-2 py-1 rounded-full">
          <Lock className="h-3 w-3" />
          <span>Locked</span>
        </div>
      )}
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
        onConfigChange={isReusable ? () => {} : onConfigChange}
        selectedLanguage={selectedLanguage}
        onLanguageUpdate={onLanguageUpdate}
        isLocked={isReusable}
        necigBaseUrl={necigBaseUrl}
      />
    </div>
  );
}

function ProductGridSettings({ 
  config, 
  updateField 
}: { 
  config: Record<string, any>;
  updateField: (field: string, value: any) => void;
}) {
  const [skuInput, setSkuInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();
  
  // Use ref to track latest products to avoid stale closure issues
  const pimProductsRef = useRef<PIMProduct[]>(config.pimProducts || []);
  
  // Keep ref in sync with config
  useEffect(() => {
    pimProductsRef.current = config.pimProducts || [];
  }, [config.pimProducts]);

  const fieldVisibility = config.fieldVisibility || {
    showName: true,
    showPrice: true,
    showSalePrice: true,
    showCategory: false,
    showGender: false,
    showColor: false,
    showStock: false,
  };

  const updateFieldVisibility = (field: string, value: boolean) => {
    updateField("fieldVisibility", { ...fieldVisibility, [field]: value });
  };

  const addPIMProducts = async () => {
    if (!skuInput.trim()) return;
    
    const newSkus = skuInput
      .split(/[,\n\s]+/)
      .map(s => s.trim())
      .filter(s => s.length > 0);
    
    if (newSkus.length === 0) return;

    setIsLoading(true);
    try {
      const response = await fetch("/api/email-builder/pim/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          skus: newSkus, 
          country: config.pimCountry || "SI" 
        }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to fetch products");
      }
      
      const products: PIMProduct[] = await response.json();
      
      console.log("🔍 PIM Response:", products.length, "products returned");
      console.log("🔍 Products:", products.map(p => ({ sku: p.sku, variantSku: p.variantSku, name: p.name })));
      
      if (products.length === 0) {
        toast({
          title: "No products found",
          description: "None of the entered SKUs were found in PIM",
          variant: "destructive",
        });
        return;
      }

      // Use ref for latest products to avoid stale closure issues
      const existingProducts = pimProductsRef.current;
      console.log("🔍 Existing products in ref:", existingProducts.length, existingProducts.map(p => p.variantSku || p.sku));
      
      // Use variantSku for duplicate detection (includes color code)
      const existingSkus = new Set(existingProducts.map((p: PIMProduct) => p.variantSku || p.sku));
      console.log("🔍 Existing SKUs set:", [...existingSkus]);
      
      const newProducts = products.filter(p => {
        const productKey = p.variantSku || p.sku;
        const isDuplicate = existingSkus.has(productKey);
        console.log(`🔍 Product ${productKey}: isDuplicate=${isDuplicate}`);
        return !isDuplicate;
      });
      
      console.log("🔍 New products after filtering:", newProducts.length);
      
      const updatedProducts = [...existingProducts, ...newProducts];
      
      // Update both ref and state
      pimProductsRef.current = updatedProducts;
      updateField("pimProducts", updatedProducts);
      setSkuInput("");
      
      toast({
        title: "Products added",
        description: `Added ${newProducts.length} product(s) from PIM`,
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to fetch products from PIM",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const removePIMProduct = (variantSku: string) => {
    const products = (config.pimProducts || []).filter((p: PIMProduct) => (p.variantSku || p.sku) !== variantSku);
    updateField("pimProducts", products);
  };

  const pimProducts: PIMProduct[] = config.pimProducts || [];

  return (
    <>
      <div>
        <Label>Section Title</Label>
        <Input
          value={config.sectionTitle || ""}
          onChange={(e) => updateField("sectionTitle", e.target.value)}
          placeholder="e.g., New Arrivals, Best Sellers"
        />
      </div>

      <div>
        <Label>Style</Label>
        <Select
          value={config.style || "compact"}
          onValueChange={(v) => updateField("style", v)}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="compact">Compact (No Spacing)</SelectItem>
            <SelectItem value="spaced">Spaced (With Gap)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {config.style === "spaced" && (
        <div>
          <Label>Gap Between Products (px)</Label>
          <Input
            type="number"
            min={0}
            max={50}
            value={config.productGap !== undefined ? config.productGap : 10}
            onChange={(e) => updateField("productGap", parseInt(e.target.value) || 0)}
          />
        </div>
      )}

      <div>
        <Label>Country (for pricing)</Label>
        <Select
          value={config.pimCountry || "SI"}
          onValueChange={(v) => updateField("pimCountry", v)}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="SI">Slovenia (EUR)</SelectItem>
            <SelectItem value="HR">Croatia (EUR)</SelectItem>
            <SelectItem value="RS">Serbia (RSD)</SelectItem>
            <SelectItem value="RO">Romania (RON)</SelectItem>
            <SelectItem value="BG">Bulgaria (BGN)</SelectItem>
            <SelectItem value="DE">Germany (EUR)</SelectItem>
            <SelectItem value="AT">Austria (EUR)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label>Button Text</Label>
        <Input
          value={config.buttonText || ""}
          onChange={(e) => updateField("buttonText", e.target.value)}
          placeholder="Shop Now"
        />
        <p className="text-xs text-gray-500 mt-1">Leave empty to hide the button</p>
      </div>

      <div className="border-t pt-3 mt-2">
        <Label className="text-sm font-medium">Add Products by SKU</Label>
        <p className="text-xs text-gray-500 mb-2">
          Enter SKUs separated by commas or new lines (e.g., 1046905_38271)
        </p>
        <div className="flex gap-2">
          <Input
            value={skuInput}
            onChange={(e) => setSkuInput(e.target.value)}
            placeholder="1046905_38271, 1021175"
            onKeyDown={(e) => e.key === "Enter" && addPIMProducts()}
          />
          <Button 
            size="sm" 
            onClick={addPIMProducts}
            disabled={isLoading || !skuInput.trim()}
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {pimProducts.length > 0 && (
        <div>
          <Label className="text-sm font-medium">PIM Products ({pimProducts.length})</Label>
          <div className="space-y-2 mt-2 max-h-48 overflow-y-auto border rounded p-2">
            {pimProducts.map((product, index) => (
              <div key={product.variantSku || product.sku || `pim-${index}`} className="flex items-center gap-2 p-2 bg-gray-50 rounded">
                {product.primaryImageUrl && (
                  <img 
                    src={product.primaryImageUrl} 
                    alt={product.name} 
                    className="w-10 h-10 object-cover rounded"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{product.name}</p>
                  <p className="text-xs text-gray-500">{product.variantSku || product.sku}</p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6 shrink-0"
                  onClick={() => removePIMProduct(product.variantSku || product.sku)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="border-t pt-3 mt-2">
        <Label className="text-sm font-medium mb-2 block">Display Fields</Label>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={fieldVisibility.showName !== false}
              onCheckedChange={(v) => updateFieldVisibility("showName", !!v)}
            />
            <Label className="text-xs">Name</Label>
          </div>
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={fieldVisibility.showPrice !== false}
              onCheckedChange={(v) => updateFieldVisibility("showPrice", !!v)}
            />
            <Label className="text-xs">Price</Label>
          </div>
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={fieldVisibility.showSalePrice !== false}
              onCheckedChange={(v) => updateFieldVisibility("showSalePrice", !!v)}
            />
            <Label className="text-xs">Sale Price</Label>
          </div>
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={fieldVisibility.showCategory}
              onCheckedChange={(v) => updateFieldVisibility("showCategory", !!v)}
            />
            <Label className="text-xs">Category</Label>
          </div>
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={fieldVisibility.showGender}
              onCheckedChange={(v) => updateFieldVisibility("showGender", !!v)}
            />
            <Label className="text-xs">Gender</Label>
          </div>
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={fieldVisibility.showColor}
              onCheckedChange={(v) => updateFieldVisibility("showColor", !!v)}
            />
            <Label className="text-xs">Color</Label>
          </div>
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={fieldVisibility.showStock}
              onCheckedChange={(v) => updateFieldVisibility("showStock", !!v)}
            />
            <Label className="text-xs">Stock Status</Label>
          </div>
        </div>
      </div>

    </>
  );
}

const ModuleLabel = ({ type }: { type: string }) => {
  const labelMap: Record<string, string> = {
    hero: "Hero",
    text: "Text",
    "two-column": "Two Column",
    "products": "Products",
    button: "Button",
    spacer: "Spacer",
    image: "Image",
    countdown: "Countdown"
  };
  return (
    <div className="absolute top-1 left-1 z-10 bg-gray-800 text-white text-xs px-2 py-0.5 rounded opacity-70">
      {labelMap[type] || type}
    </div>
  );
};

function WYSIWYGModulePreview({ 
  instance, 
  onConfigChange,
  selectedLanguage = "sl",
  onLanguageUpdate,
  isLocked = false,
  necigBaseUrl
}: { 
  instance: ModuleInstance;
  onConfigChange: (config: Record<string, any>) => void;
  selectedLanguage?: SupportedLanguage;
  onLanguageUpdate?: (moduleId: string, language: SupportedLanguage, htmlTemplate: string) => void;
  isLocked?: boolean;
  necigBaseUrl?: string;
}) {
  const config: Record<string, any> = { ...instance.module.config, ...instance.config, _necigBaseUrl: necigBaseUrl };
  const type = instance.module.type;
  
  const moduleLanguages = (instance.module.languages || {}) as Record<SupportedLanguage, LanguageContent | undefined>;
  // For SL, also check languages.sl.htmlTemplate (not just for other languages)
  const translatedContent = moduleLanguages[selectedLanguage] || null;

  const updateField = (field: string, value: string) => {
    onConfigChange({ ...instance.config, [field]: value });
  };

  const handleTranslationEdit = (e: React.FormEvent<HTMLDivElement>) => {
    if (onLanguageUpdate && selectedLanguage !== "sl") {
      const newHtml = (e.target as HTMLDivElement).innerHTML;
      onLanguageUpdate(instance.module._id, selectedLanguage, newHtml);
    }
  };

  if (translatedContent?.htmlTemplate) {
    return (
      <div className="relative">
        <div className="absolute top-2 right-2 z-10 flex gap-1">
          <Badge className="bg-blue-500 text-white text-xs">
            {languageLabels[selectedLanguage]}
          </Badge>
          {!isLocked && (
            <Badge className="bg-green-500 text-white text-xs">
              Editable
            </Badge>
          )}
        </div>
        <div 
          contentEditable={!isLocked}
          suppressContentEditableWarning
          dangerouslySetInnerHTML={{ __html: translatedContent.htmlTemplate }}
          onBlur={isLocked ? undefined : handleTranslationEdit}
          className={isLocked ? "" : "outline-none focus:ring-2 focus:ring-blue-300 rounded"}
          style={{ minHeight: '20px' }}
        />
      </div>
    );
  }

  if (selectedLanguage !== "sl") {
    return (
      <div className="p-8 text-center bg-gray-50 border-2 border-dashed border-gray-200 rounded-lg">
        <Globe className="h-8 w-8 mx-auto text-gray-400 mb-2" />
        <p className="text-gray-500 text-sm">No {languageLabels[selectedLanguage]} translation</p>
        <p className="text-gray-400 text-xs mt-1">Use "Translate" button to create translations</p>
      </div>
    );
  }

  switch (type) {
    case "hero": {
      // Universal Hero - supports image or color background with optional components
      const backgroundMode = config.backgroundMode || "color";
      const hasImage = backgroundMode === "image" && config.heroImage;
      const contentAlign = config.contentAlign || "center";
      const textAlignMap: Record<string, "left" | "center" | "right"> = { left: "left", center: "center", right: "right" };
      
      // Calculate content width: 600px total minus padding on both sides
      const paddingSize = parseInt(config.globalPaddingSize || "0") || 0;
      const contentWidth = 600 - (paddingSize * 2);
      
      return (
        <div 
          style={{ 
            backgroundColor: config.globalPaddingColor || "transparent",
            padding: config.globalPaddingSize || "0px",
            maxWidth: "600px",
            margin: "0 auto",
            position: "relative"
          }}
        >
          <ModuleLabel type="hero" />
          <div 
            style={{ 
              backgroundColor: config.backgroundColor || "#ffffff",
              padding: "40px 20px",
              backgroundImage: hasImage ? `url(${config.heroImage})` : undefined,
              backgroundSize: config.backgroundSize || "cover",
              backgroundPosition: config.imagePosition || "center center",
              backgroundRepeat: "no-repeat",
              width: "100%",
              maxWidth: `${contentWidth}px`,
              margin: "0 auto",
              minHeight: "500px",
              display: "flex",
              flexDirection: "column",
              justifyContent: config.verticalAlign === "top" ? "flex-start" : config.verticalAlign === "bottom" ? "flex-end" : "center",
              position: "relative"
            }}
            className="hero-banner-content responsive-hero"
          >
            {/* Overlay for image backgrounds */}
            {hasImage && config.showOverlay && (
              <div style={{ 
                position: "absolute", 
                inset: 0, 
                backgroundColor: config.overlayColor || "rgba(0,0,0,0.4)" 
              }} />
            )}
            
            {/* Content container */}
            <div style={{ 
              position: "relative", 
              maxWidth: config.contentMaxWidth || "540px", 
              margin: "0 auto",
              textAlign: textAlignMap[contentAlign] || "center",
              width: "100%"
            }}>
              {/* Tags */}
              {config.showTags && (
                <div style={{ marginBottom: config.tagsMarginBottom || "16px", textAlign: textAlignMap[config.tagsAlign || "center"] }}>
                  <EditableText
                    value={config.tagText || "NEW"}
                    onChange={(v) => updateField("tagText", v)}
                    tag="span"
                    style={{
                      display: "inline-block",
                      fontFamily: config.tagFontFamily || "TTNormsProRegular, Arial, sans-serif",
                      fontSize: config.tagFontSize || "12px",
                      fontWeight: config.tagFontWeight || "600",
                      color: config.tagTextColor || "#ffffff",
                      backgroundColor: config.tagBgColor || "#1E3A5F",
                      padding: config.tagPadding || "4px 12px",
                      borderRadius: config.tagBorderRadius || "4px",
                      textTransform: config.tagTextTransform || "uppercase",
                      letterSpacing: config.tagLetterSpacing || "0.5px"
                    }}
                    placeholder="Tag text"
                  />
                </div>
              )}
              
              {/* Title */}
              {config.showTitle !== false && (
                <EditableText
                  value={config.titleText || "Your Headline Here"}
                  onChange={(v) => updateField("titleText", v)}
                  tag={config.titleTag || "h1"}
                  style={{
                    margin: `0 0 ${config.titleMarginBottom || "16px"} 0`,
                    fontFamily: config.titleFontFamily || "TTNormsProBold, Arial, sans-serif",
                    fontSize: config.titleFontSize || "36px",
                    fontWeight: config.titleFontWeight || "700",
                    color: hasImage && config.showOverlay ? "#ffffff" : (config.titleColor || "#1E3A5F"),
                    lineHeight: config.titleLineHeight || "1.2",
                    textAlign: textAlignMap[config.titleTextAlign || "center"],
                    textTransform: config.titleTextTransform || "none",
                    letterSpacing: config.titleLetterSpacing || "0"
                  }}
                  placeholder="Click to edit headline"
                />
              )}
              
              {/* Subtitle */}
              {config.showSubtitle !== false && (
                <EditableText
                  value={config.subtitleText || "Add your subheadline text here"}
                  onChange={(v) => updateField("subtitleText", v)}
                  tag="p"
                  style={{
                    margin: `0 0 ${config.subtitleMarginBottom || "24px"} 0`,
                    fontFamily: config.subtitleFontFamily || "TTNormsProRegular, Arial, sans-serif",
                    fontSize: config.subtitleFontSize || "16px",
                    fontWeight: config.subtitleFontWeight || "400",
                    color: hasImage && config.showOverlay ? "#ffffff" : (config.subtitleColor || "#4B5563"),
                    lineHeight: config.subtitleLineHeight || "1.5",
                    textAlign: textAlignMap[config.subtitleTextAlign || "center"]
                  }}
                  placeholder="Click to edit subheadline"
                />
              )}
              
              {/* Counter - NECIG Animated GIF */}
              {config.showCounter && (
                <div style={{ marginBottom: config.counterMarginBottom || "24px", display: "flex", justifyContent: "center" }}>
                  {config.counterEndDate ? (
                    (() => {
                      const necigBaseUrl = "https://necig-production.up.railway.app";
                      const params = new URLSearchParams();
                      params.set("time", config.counterEndDate);
                      params.set("tz", config.counterTimezone || "Europe/Ljubljana");
                      params.set("width", String(config.counterWidth || 400));
                      params.set("height", String(config.counterHeight || 80));
                      if (config.counterBgColor && config.counterBgColor !== "transparent") {
                        params.set("bg", config.counterBgColor.replace("#", ""));
                      }
                      params.set("color", (config.counterNumberColor || "1E3A5F").replace("#", ""));
                      params.set("labelColor", (config.counterLabelColor || "6B7280").replace("#", ""));
                      if (config.counterSeparatorColor) {
                        params.set("separatorColor", config.counterSeparatorColor.replace("#", ""));
                      }
                      params.set("font", config.counterFont || "BebasNeue");
                      params.set("fontSize", String(config.counterFontSize || 36));
                      if (config.counterFontWeight) params.set("fontWeight", config.counterFontWeight);
                      if (config.counterLabelStyle) params.set("labelStyle", config.counterLabelStyle);
                      if (config.counterLabelCase) params.set("labelCase", config.counterLabelCase);
                      const labels = [
                        config.counterLabelDays || "DAYS",
                        config.counterLabelHours || "HOURS", 
                        config.counterLabelMin || "MIN",
                        config.counterLabelSec || "SEC"
                      ].join(",");
                      params.set("labels", labels);
                      if (config.counterSeparator) params.set("separator", config.counterSeparator);
                      if (config.counterSpacing) params.set("spacing", String(config.counterSpacing));
                      if (config.counterShowDays === false) params.set("showDays", "false");
                      if (config.counterShowHours === false) params.set("showHours", "false");
                      if (config.counterShowMinutes === false) params.set("showMinutes", "false");
                      if (config.counterShowSeconds === false) params.set("showSeconds", "false");
                      const necigUrl = `${necigBaseUrl}/countdown?${params.toString()}`;
                      return (
                        <img 
                          src={necigUrl} 
                          alt="Countdown Timer"
                          style={{ 
                            maxWidth: "100%", 
                            height: "auto",
                            display: "block"
                          }}
                        />
                      );
                    })()
                  ) : (
                    <div style={{ 
                      padding: "16px 24px", 
                      backgroundColor: "#f5f5f5", 
                      borderRadius: "8px",
                      textAlign: "center",
                      color: "#6B7280",
                      fontSize: "14px"
                    }}>
                      Set countdown end date in Counter Settings
                    </div>
                  )}
                </div>
              )}
              
              {/* Primary Button */}
              {config.showButton !== false && (
                <div style={{ marginTop: config.buttonMarginTop || "0", marginBottom: config.buttonMarginBottom || "0" }}>
                  <EditableText
                    value={config.buttonText || "Shop Now"}
                    onChange={(v) => updateField("buttonText", v)}
                    tag="span"
                    style={{
                      display: "inline-block",
                      padding: config.buttonPadding || "14px 32px",
                      fontFamily: config.buttonFontFamily || "TTNormsProMedium, Arial, sans-serif",
                      fontSize: config.buttonFontSize || "14px",
                      fontWeight: config.buttonFontWeight || "600",
                      color: config.buttonTextColor || "#ffffff",
                      backgroundColor: config.buttonBgColor || "#1E3A5F",
                      borderRadius: config.buttonBorderRadius || "4px",
                      border: `1px solid ${config.buttonBorderColor || config.buttonBgColor || "#1E3A5F"}`,
                      textTransform: config.buttonTextTransform || "uppercase",
                      letterSpacing: config.buttonLetterSpacing || "1px",
                      cursor: "pointer"
                    }}
                    placeholder="Button Text"
                  />
                </div>
              )}
              
              {/* Secondary Button */}
              {config.showSecondaryButton && (
                <div style={{ marginTop: config.secondaryButtonMarginTop || "12px" }}>
                  <EditableText
                    value={config.secondaryButtonText || "Learn More"}
                    onChange={(v) => updateField("secondaryButtonText", v)}
                    tag="span"
                    style={{
                      display: "inline-block",
                      padding: config.secondaryButtonPadding || "14px 32px",
                      fontFamily: config.secondaryButtonFontFamily || "TTNormsProMedium, Arial, sans-serif",
                      fontSize: config.secondaryButtonFontSize || "14px",
                      fontWeight: config.secondaryButtonFontWeight || "500",
                      color: config.secondaryButtonTextColor || "#1E3A5F",
                      backgroundColor: config.secondaryButtonBgColor || "transparent",
                      borderRadius: config.secondaryButtonBorderRadius || "4px",
                      border: config.secondaryButtonBorder ? `1px solid ${config.secondaryButtonBorderColor || "#1E3A5F"}` : "none",
                      cursor: "pointer"
                    }}
                    placeholder="Secondary Button"
                  />
                </div>
              )}
            </div>
          </div>
          
          {/* Image upload for background mode */}
          {backgroundMode === "image" && !config.heroImage && (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-100">
              <InlineImageEditor
                imageUrl=""
                width={100}
                widthUnit="%"
                alignment="center"
                altText=""
                linkUrl=""
                onSave={(url) => updateField("heroImage", url)}
                onSettingsChange={() => {}}
              />
            </div>
          )}
        </div>
      );
    }

    case "text": {
      const textStyle = config.style || "simple";
      const fontFamily = config.fontFamily || "TTRegular";
      const fontFamilyStyle = `'${fontFamily}', 'TT Norms Pro', Arial, sans-serif`;
      const bgColor = config.contentBgColor || config.backgroundColor || "#ffffff";
      const txtColor = config.contentTextColor || config.textColor || "#333";
      const textSize = config.textSize || "16px";
      const textPosition = config.textPosition || "left";
      const paddingTop = config.desktopPaddingTop || "20px";
      const paddingRight = config.desktopPaddingRight || "0px";
      const paddingBottom = config.desktopPaddingBottom || "20px";
      const paddingLeft = config.desktopPaddingLeft || "0px";
      
      // Wrapper for 600px max-width
      const wrapperStyle: React.CSSProperties = {
        maxWidth: "600px",
        margin: "0 auto",
        width: "100%",
        position: "relative"
      };
      
      // Featured style - highlighted background
      if (textStyle === "featured") {
        return (
          <div style={wrapperStyle}>
            <ModuleLabel type="text" />
            <div 
              style={{ 
                backgroundColor: bgColor, 
                paddingTop: paddingTop,
                paddingRight: paddingRight,
                paddingBottom: paddingBottom,
                paddingLeft: paddingLeft,
                color: txtColor,
                borderLeft: `4px solid ${config.accentColor || "#1E3A5F"}`,
                fontFamily: fontFamilyStyle,
                fontSize: textSize,
                textAlign: textPosition as "left" | "center" | "right"
              }}
            >
              <EditableHtml
                value={config.content || ""}
                onChange={(v) => updateField("content", v)}
                style={{ lineHeight: config.lineHeight || "1.6", fontSize: textSize }}
                placeholder="<p>Click to edit featured text...</p>"
              />
            </div>
          </div>
        );
      }
      
      // Quote style - blockquote appearance
      if (textStyle === "quote") {
        return (
          <div style={wrapperStyle}>
            <ModuleLabel type="text" />
            <div 
              style={{ 
                backgroundColor: bgColor, 
                paddingTop: paddingTop,
                paddingRight: paddingRight,
                paddingBottom: paddingBottom,
                paddingLeft: paddingLeft,
                color: txtColor,
                textAlign: textPosition as "left" | "center" | "right",
                fontFamily: fontFamilyStyle,
                fontSize: textSize
              }}
            >
              <div style={{ fontSize: "48px", color: "#ddd", lineHeight: 1, marginBottom: "10px" }}>"</div>
              <EditableHtml
                value={config.content || ""}
                onChange={(v) => updateField("content", v)}
                style={{ lineHeight: config.lineHeight || "1.8", fontStyle: "italic", fontSize: textSize }}
                placeholder="<p>Click to edit quote...</p>"
              />
            </div>
          </div>
        );
      }
      
      // Callout style - attention-grabbing box
      if (textStyle === "callout") {
        return (
          <div style={wrapperStyle}>
            <ModuleLabel type="text" />
            <div 
              style={{ 
                backgroundColor: bgColor || "#fff3cd", 
                paddingTop: paddingTop,
                paddingRight: paddingRight,
                paddingBottom: paddingBottom,
                paddingLeft: paddingLeft,
                color: txtColor || "#856404",
                borderRadius: "8px",
                border: `1px solid ${txtColor || "#ffc107"}`,
                fontFamily: fontFamilyStyle,
                fontSize: textSize,
                textAlign: textPosition as "left" | "center" | "right"
              }}
            >
              <EditableHtml
                value={config.content || ""}
                onChange={(v) => updateField("content", v)}
                style={{ lineHeight: config.lineHeight || "1.6", fontSize: textSize }}
                placeholder="<p>Click to edit callout text...</p>"
              />
            </div>
          </div>
        );
      }
      
      // Simple style (default)
      return (
        <div style={wrapperStyle}>
          <ModuleLabel type="text" />
          <div 
            style={{ 
              backgroundColor: bgColor, 
              paddingTop: paddingTop,
              paddingRight: paddingRight,
              paddingBottom: paddingBottom,
              paddingLeft: paddingLeft,
              color: txtColor,
              fontFamily: fontFamilyStyle,
              fontSize: textSize,
              textAlign: textPosition as "left" | "center" | "right"
            }}
          >
            <EditableHtml
              value={config.content || ""}
              onChange={(v) => updateField("content", v)}
              style={{ lineHeight: config.lineHeight || "1.6", fontSize: textSize, margin: 0 }}
              placeholder="<p>Click to edit text content...</p>"
            />
          </div>
        </div>
      );
    }

    case "two-column":
      const ratio = config.columnRatio || "50-50";
      const [left, right] = ratio.split("-");
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", padding: "20px", position: "relative" }}>
          <ModuleLabel type="two-column" />
          <div style={{ display: "flex", gap: config.gap || "20px" }}>
            <div style={{ flex: left }}>
              <EditableHtml
                value={config.leftContent || ""}
                onChange={(v) => updateField("leftContent", v)}
                style={{ minHeight: "60px" }}
                placeholder="<p>Left column - click to edit</p>"
              />
            </div>
            <div style={{ flex: right }}>
              <EditableHtml
                value={config.rightContent || ""}
                onChange={(v) => updateField("rightContent", v)}
                style={{ minHeight: "60px" }}
                placeholder="<p>Right column - click to edit</p>"
              />
            </div>
          </div>
        </div>
      );

    case "products": {
      const pimProductsData: PIMProduct[] = config.pimProducts || [];
      const productStyle = config.style || "compact";
      const productGap = productStyle === "spaced" ? (config.productGap || 10) : 0;
      const cols = Math.min(pimProductsData.length || 1, 4);
      const fields = config.fieldVisibility || {
        showName: true,
        showPrice: true,
        showSalePrice: true,
        showCategory: false,
        showGender: false,
        showColor: false,
        showStock: false,
      };
            
      const renderPIMProduct = (product: PIMProduct, index: number) => {
        const hasDiscount = product.salePrice && product.price && product.salePrice < product.price;
        const uniqueKey = product.variantSku || product.sku || `pim-${index}`;
        return (
          <div key={uniqueKey} style={{ textAlign: "center", overflow: "hidden", minWidth: 0 }}>
            <a href={product.url || "#"} style={{ textDecoration: "none", color: "inherit", display: "block" }}>
              {product.primaryImageUrl ? (
                <img 
                  src={product.primaryImageUrl} 
                  alt={product.name} 
                  style={{ 
                    maxWidth: "100%", 
                    height: "auto", 
                    boxShadow: "none"
                  }} 
                />
              ) : (
                <div style={{ width: "100%", height: "150px", backgroundColor: "#f0f0f0", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ color: "#999" }}>No Image</span>
                </div>
              )}
              {fields.showName !== false && (
                <p style={{ 
                  fontWeight: "bold", 
                  margin: "10px 0 5px", 
                  fontSize: "14px",
                  wordBreak: "break-word",
                  overflowWrap: "break-word",
                  whiteSpace: "normal",
                  lineHeight: "1.3"
                }}>{product.name}</p>
              )}
              {fields.showCategory && product.category && (
                <p style={{ fontSize: "12px", color: "#888", margin: "0 0 3px" }}>{product.category}</p>
              )}
              {fields.showGender && product.gender && (
                <p style={{ fontSize: "12px", color: "#888", margin: "0 0 3px" }}>{product.gender}</p>
              )}
              {fields.showColor && product.colorName && (
                <p style={{ fontSize: "12px", color: "#888", margin: "0 0 3px" }}>{product.colorName}</p>
              )}
              {fields.showPrice !== false && product.price && (
                <p style={{ margin: "0 0 5px" }}>
                  {hasDiscount && fields.showSalePrice !== false ? (
                    <>
                      <span style={{ textDecoration: "line-through", color: "#999", marginRight: "8px" }}>
                        {product.price} {product.currency}
                      </span>
                      <span style={{ fontWeight: "bold", color: "#c00" }}>
                        {product.salePrice} {product.currency}
                      </span>
                    </>
                  ) : (
                    <span style={{ fontWeight: "bold" }}>{product.price} {product.currency}</span>
                  )}
                </p>
              )}
              {fields.showStock && (
                <p style={{ fontSize: "11px", color: product.inStock ? "#2a9d2a" : "#c00", margin: "0 0 5px" }}>
                  {product.inStock ? "In Stock" : "Out of Stock"}
                </p>
              )}
            </a>
            {config.buttonText && (
              <a 
                href={product.url || "#"} 
                style={{ 
                  display: "inline-block",
                  backgroundColor: "#1E3A5F", 
                  color: "#fff", 
                  padding: "8px 16px", 
                  border: "none", 
                  textDecoration: "none",
                  fontSize: "13px",
                  marginTop: "5px"
                }}
              >
                {config.buttonText}
              </a>
            )}
          </div>
        );
      };

      
      return (
        <div style={{ backgroundColor: config.backgroundColor || "#ffffff", position: "relative" }}>
          <ModuleLabel type="products" />
          <div style={{ maxWidth: "600px", margin: "0 auto" }}>
            {config.sectionTitle && (
              <h2 style={{ 
                fontFamily: "'TT Norms Pro', Arial, sans-serif",
                fontSize: "24px",
                fontWeight: "bold",
                color: "#001931",
                textAlign: "center",
                margin: "0 0 20px",
                padding: "0"
              }}>
                {config.sectionTitle}
              </h2>
            )}
            <div style={{ 
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`, 
              gap: `${productGap}px`
            }}>
              {pimProductsData.length > 0 ? (
                pimProductsData.map((product, index) => renderPIMProduct(product, index))
              ) : (
                <div 
                  style={{ gridColumn: `span ${cols}`, textAlign: "center", color: "#666", padding: "40px", border: "2px dashed #ccc", borderRadius: "8px", backgroundColor: "#f9f9f9" }}
                >
                  <Grid3X3 className="h-10 w-10 mx-auto mb-3 text-gray-400" />
                  <p style={{ fontWeight: "bold", marginBottom: "8px" }}>No products added yet</p>
                  <p style={{ fontSize: "13px", color: "#888" }}>
                    Enter product SKUs in the settings panel<br/>
                    (e.g., 1046905_38271) and click +
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    case "header":
      return (
        <div style={{ 
          backgroundColor: config.backgroundColor || "#fffffe", 
          padding: config.padding || "20px",
          textAlign: "center"
        }}>
          {config.logoUrl ? (
            <img 
              src={config.logoUrl} 
              alt={config.logoAlt || "Logo"} 
              style={{ 
                width: config.logoWidth || "150px", 
                height: "auto",
                display: "inline-block"
              }}
            />
          ) : (
            <div style={{ 
              padding: "20px", 
              color: "#999", 
              fontSize: "14px",
              border: "1px dashed #ccc"
            }}>
              {isLocked ? "[Header - Configure in Module Library]" : "[Header Logo - Set URL in settings]"}
            </div>
          )}
        </div>
      );

    case "footer":
      if (isLocked) {
        return (
          <div style={{ 
            backgroundColor: config.backgroundColor || "#001931", 
            padding: "35px 46px", 
            textAlign: "center", 
            fontSize: "12px", 
            color: config.textColor || "#ffffff",
            fontFamily: "'TT Norms Pro', Arial, sans-serif"
          }}>
            <p style={{ margin: "0 0 10px", lineHeight: "1.4" }}>
              {config.contactText || "Footer contact text (edit in Module Library)"}
            </p>
            <p style={{ margin: "0 0 10px" }}>
              <span style={{ marginRight: "25px" }}>{config.contactEmail || "email@example.com"}</span>
              <span>{config.contactPhone || "+00 000 000 000"}</span>
            </p>
            <p style={{ margin: "0 0 10px" }}>
              <a href={config.termsUrl || "#"} style={{ color: config.textColor || "#ffffff", textDecoration: "underline" }}>
                {config.termsText || "Terms and Conditions"}
              </a>
            </p>
            <p style={{ margin: "0 0 10px" }}>
              <a href={config.privacyUrl || "#"} style={{ color: config.textColor || "#ffffff", textDecoration: "underline" }}>
                {config.privacyText || "Privacy Policy"}
              </a>
            </p>
            <p style={{ margin: "0 0 10px" }}>
              <a href={config.loyaltyUrl || "#"} style={{ color: config.textColor || "#ffffff", textDecoration: "underline" }}>
                {config.loyaltyText || "Loyalty Terms"}
              </a>
            </p>
            <p style={{ margin: "0 0 10px", lineHeight: "1.4" }}>
              {config.consentText || "You received this email because you consented to receive notifications."}
            </p>
            <p style={{ margin: "0 0 10px" }}>
              <span>{config.companyName || "Company Name"}</span>
              <span>, </span>
              <span>{config.companyAddress || "Company Address"}</span>
            </p>
            <div style={{ margin: "10px 0" }}>
              {config.footerLogoUrl && (
                <img src={config.footerLogoUrl} alt="Logo" style={{ width: "111px", height: "auto" }} />
              )}
            </div>
            <p style={{ margin: 0 }}>
              <a href={config.unsubscribeUrl || "#"} style={{ color: config.textColor || "#ffffff", textDecoration: "underline" }}>
                {config.unsubscribeText || "Unsubscribe"}
              </a>
            </p>
          </div>
        );
      }
      return (
        <div style={{ 
          backgroundColor: config.backgroundColor || "#001931", 
          padding: "35px 46px", 
          textAlign: "center", 
          fontSize: "12px", 
          color: config.textColor || "#ffffff",
          fontFamily: "'TT Norms Pro', Arial, sans-serif"
        }}>
          <EditableText
            value={config.contactText || ""}
            onChange={(v) => updateField("contactText", v)}
            tag="p"
            style={{ margin: "0 0 10px", lineHeight: "1.4" }}
            placeholder="Pentru informații suplimentare sau întrebări, vă rugăm să folosiți datele de contact de mai jos."
          />
          <p style={{ margin: "0 0 10px" }}>
            <EditableText
              value={config.contactEmail || ""}
              onChange={(v) => updateField("contactEmail", v)}
              tag="span"
              style={{ marginRight: "25px" }}
              placeholder="info@yourbrand.com"
            />
            <EditableText
              value={config.contactPhone || ""}
              onChange={(v) => updateField("contactPhone", v)}
              tag="span"
              placeholder="+40 (727) 837 616"
            />
          </p>
          <p style={{ margin: "0 0 10px" }}>
            <a href={config.termsUrl || "#"} style={{ color: config.textColor || "#ffffff", textDecoration: "underline" }}>
              <EditableText
                value={config.termsText || ""}
                onChange={(v) => updateField("termsText", v)}
                tag="span"
                placeholder="Termeni și condiții de utilizare a magazinului online"
              />
            </a>
          </p>
          <p style={{ margin: "0 0 10px" }}>
            <a href={config.privacyUrl || "#"} style={{ color: config.textColor || "#ffffff", textDecoration: "underline" }}>
              <EditableText
                value={config.privacyText || ""}
                onChange={(v) => updateField("privacyText", v)}
                tag="span"
                placeholder="Prelucrarea datelor cu caracter personal și GDPR"
              />
            </a>
          </p>
          <p style={{ margin: "0 0 10px" }}>
            <a href={config.loyaltyUrl || "#"} style={{ color: config.textColor || "#ffffff", textDecoration: "underline" }}>
              <EditableText
                value={config.loyaltyText || ""}
                onChange={(v) => updateField("loyaltyText", v)}
                tag="span"
                placeholder="Termenii clubului de loialitate"
              />
            </a>
          </p>
          <EditableText
            value={config.consentText || ""}
            onChange={(v) => updateField("consentText", v)}
            tag="p"
            style={{ margin: "0 0 10px", lineHeight: "1.4" }}
            placeholder="You received this email because you consented to receive notifications about news, special promotions, and loyalty club benefits."
          />
          <p style={{ margin: "0 0 10px" }}>
            <EditableText
              value={config.companyName || ""}
              onChange={(v) => updateField("companyName", v)}
              tag="span"
              style={{ fontWeight: "normal" }}
              placeholder="Your Company Name"
            />
            <span>, </span>
            <EditableText
              value={config.companyAddress || ""}
              onChange={(v) => updateField("companyAddress", v)}
              tag="span"
              placeholder="B-dul. Iuliu Maniu, nr.7, corp Z, parter, birou 1, sector 6, 061072 - București, Romania"
            />
          </p>
          <div style={{ margin: "10px 0" }}>
            {config.footerLogoUrl && (
              <img 
                src={config.footerLogoUrl} 
                alt="Logo" 
                style={{ width: "111px", height: "auto" }}
              />
            )}
            {!config.footerLogoUrl && (
              <div style={{ color: "#ffffff", opacity: 0.5, fontSize: "10px" }}>
                [Footer Logo - Set URL in settings]
              </div>
            )}
          </div>
          <p style={{ margin: 0 }}>
            <a href={config.unsubscribeUrl || "#"} style={{ color: config.textColor || "#ffffff", textDecoration: "underline" }}>
              <EditableText
                value={config.unsubscribeText || ""}
                onChange={(v) => updateField("unsubscribeText", v)}
                tag="span"
                placeholder="Unsubscribe"
              />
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
        >
          <ModuleLabel type="spacer" />
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-xs text-gray-400 flex items-center gap-1">
              <Minus className="h-3 w-3" /> {config.height || "30px"}
            </span>
          </div>
        </div>
      );

    case "button": {
      const buttonPaddingTop = config.buttonPaddingTop || "14px";
      const buttonPaddingRight = config.buttonPaddingRight || "32px";
      const buttonPaddingBottom = config.buttonPaddingBottom || "14px";
      const buttonPaddingLeft = config.buttonPaddingLeft || "32px";
      const containerPaddingTop = config.containerPaddingTop || "20px";
      const containerPaddingRight = config.containerPaddingRight || "20px";
      const containerPaddingBottom = config.containerPaddingBottom || "20px";
      const containerPaddingLeft = config.containerPaddingLeft || "20px";
      const moduleBgColor = config.moduleBgColor || "#ffffff";
      const buttonBgColor = config.buttonColor || "#1E3A5F";
      const buttonTextColor = config.buttonTextColor || "#ffffff";
      const borderRadius = config.borderRadius || "4px";
      const fontFamily = config.fontFamily || "TTNormsProMedium, Arial, sans-serif";
      const fontSize = config.fontSize || "14px";
      
      const buttonStyles = {
        paddingTop: buttonPaddingTop,
        paddingRight: buttonPaddingRight,
        paddingBottom: buttonPaddingBottom,
        paddingLeft: buttonPaddingLeft,
        fontWeight: "600" as const,
        display: "inline-block" as const,
        cursor: "pointer",
        fontFamily: fontFamily,
        fontSize: fontSize,
        backgroundColor: buttonBgColor,
        color: buttonTextColor,
        borderRadius: borderRadius,
        border: "none",
        textDecoration: "none"
      };
      
      const wrapperStyle: React.CSSProperties = {
        backgroundColor: "#f5f5f5",
        width: "100%",
        display: "flex",
        justifyContent: "center",
        position: "relative"
      };
      
      return (
        <div style={wrapperStyle}>
          <ModuleLabel type="button" />
          <div style={{ 
            maxWidth: "600px",
            width: "100%",
            margin: "0 auto",
            backgroundColor: moduleBgColor,
            paddingTop: containerPaddingTop,
            paddingRight: containerPaddingRight,
            paddingBottom: containerPaddingBottom,
            paddingLeft: containerPaddingLeft,
            textAlign: config.alignment || "center" as const
          }}>
            <EditableText
              value={config.text || ""}
              onChange={(v) => updateField("text", v)}
              tag="span"
              style={buttonStyles}
              placeholder="Button"
            />
          </div>
        </div>
      );
    }

    case "image": {
      const imageWidth = config.imageWidth || "100";
      const imageHeight = config.desktopHeight || "400";
      const imageAlignment = config.imageAlignment || "center";
      const imagePosition = config.imagePosition || "center";
      const moduleBgColor = config.backgroundColor || "#ffffff";
      const paddingTop = config.paddingTop || "20";
      const paddingRight = config.paddingRight || "20";
      const paddingBottom = config.paddingBottom || "20";
      const paddingLeft = config.paddingLeft || "20";
      
      const alignmentMap: Record<string, string> = {
        left: "flex-start",
        center: "center",
        right: "flex-end"
      };
      
      const wrapperStyle: React.CSSProperties = {
        width: "100%",
        display: "flex",
        justifyContent: "center",
        position: "relative"
      };
      
      const containerStyle: React.CSSProperties = {
        maxWidth: "600px",
        width: "100%",
        margin: "0 auto",
        backgroundColor: moduleBgColor,
        paddingTop: `${paddingTop}px`,
        paddingRight: `${paddingRight}px`,
        paddingBottom: `${paddingBottom}px`,
        paddingLeft: `${paddingLeft}px`,
        display: "flex",
        justifyContent: alignmentMap[imageAlignment] || "center"
      };
      
      const imageContainerStyle: React.CSSProperties = {
        width: `${imageWidth}%`,
        height: `${imageHeight}px`,
        overflow: "hidden",
        display: "flex",
        alignItems: imagePosition === "top" ? "flex-start" : imagePosition === "bottom" ? "flex-end" : "center",
        justifyContent: imagePosition === "left" ? "flex-start" : imagePosition === "right" ? "flex-end" : "center"
      };
      
      return (
        <div style={wrapperStyle}>
          <ModuleLabel type="image" />
          <div style={containerStyle}>
            <div style={imageContainerStyle}>
              <InlineImageEditor
                imageUrl={config.imageUrl || ""}
                width={parseInt(imageWidth) || 100}
                widthUnit="%"
                alignment={imageAlignment as "left" | "center" | "right"}
                altText={config.imageAlt || ""}
                linkUrl={config.linkUrl || ""}
                onSave={(url) => updateField("imageUrl", url)}
                onSettingsChange={(settings) => {
                  if (settings.altText !== undefined) updateField("imageAlt", settings.altText);
                  if (settings.linkUrl !== undefined) updateField("linkUrl", settings.linkUrl);
                }}
                placeholder="Click to add image"
              />
            </div>
          </div>
        </div>
      );
    }

    case "countdown": {
      const targetTime = config.targetTime || "";
      const width = config.width || 600;
      const height = config.height || 120;
      const moduleBgColor = config.backgroundColor || "#ffffff";
      const padding = config.padding || "20px";
      
      const necigBaseUrl = config._necigBaseUrl || "https://necig-production.up.railway.app";
      const countdownParams = new URLSearchParams();
      
      // Required: time
      if (targetTime) {
        countdownParams.set("time", targetTime);
      } else {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        countdownParams.set("time", tomorrow.toISOString().slice(0, 16));
      }
      
      // Dimensions
      countdownParams.set("width", String(width));
      countdownParams.set("height", String(height));
      
      // Colors (use correct NECIG parameter names)
      const bgColor = (config.bg || "000000").replace("#", "");
      const numberColor = (config.color || "ffffff").replace("#", "");
      countdownParams.set("bg", bgColor);
      countdownParams.set("color", numberColor);
      if (config.labelColor) countdownParams.set("labelColor", config.labelColor.replace("#", ""));
      if (config.separatorColor) countdownParams.set("separatorColor", config.separatorColor.replace("#", ""));
      
      // Typography - Numbers
      countdownParams.set("fontSize", String(config.fontSize || 48));
      countdownParams.set("font", config.font || "BebasNeue");
      if (config.fontWeight) countdownParams.set("fontWeight", config.fontWeight);
      
      // Typography - Labels
      countdownParams.set("labelStyle", config.labelStyle || "below");
      countdownParams.set("labelCase", config.labelCase || "uppercase");
      if (config.labelFont) countdownParams.set("labelFont", config.labelFont);
      if (config.labelFontSize) countdownParams.set("labelFontSize", String(config.labelFontSize));
      if (config.labelGap !== undefined) countdownParams.set("labelGap", String(config.labelGap));
      if (config.labels) countdownParams.set("labels", config.labels);
      if (config.labelDays) countdownParams.set("labelDays", config.labelDays);
      if (config.labelHours) countdownParams.set("labelHours", config.labelHours);
      if (config.labelMinutes) countdownParams.set("labelMinutes", config.labelMinutes);
      if (config.labelSeconds) countdownParams.set("labelSeconds", config.labelSeconds);
      
      // Separator
      countdownParams.set("separator", config.separator || ":");
      if (config.separatorFont) countdownParams.set("separatorFont", config.separatorFont);
      
      // Layout
      if (config.spacing !== undefined) countdownParams.set("spacing", String(config.spacing));
      if (config.paddingX !== undefined) countdownParams.set("paddingX", String(config.paddingX));
      if (config.paddingY !== undefined) countdownParams.set("paddingY", String(config.paddingY));
      countdownParams.set("align", config.align || "center");
      if (config.verticalAlign) countdownParams.set("verticalAlign", config.verticalAlign);
      
      // Units Visibility
      if (config.showDays !== undefined) countdownParams.set("showDays", String(config.showDays));
      if (config.showHours !== undefined) countdownParams.set("showHours", String(config.showHours));
      if (config.showMinutes !== undefined) countdownParams.set("showMinutes", String(config.showMinutes));
      if (config.showSeconds !== undefined) countdownParams.set("showSeconds", String(config.showSeconds));
      
      // Number Formatting
      if (config.padNumbers !== undefined) countdownParams.set("padNumbers", String(config.padNumbers));
      if (config.minDigits !== undefined) countdownParams.set("minDigits", String(config.minDigits));
      
      // Animation
      if (config.frames !== undefined) countdownParams.set("frames", String(config.frames));
      if (config.frameDelay !== undefined) countdownParams.set("frameDelay", String(config.frameDelay));
      
      // Shadow Effects
      if (config.shadowColor) countdownParams.set("shadowColor", config.shadowColor.replace("#", ""));
      if (config.shadowBlur !== undefined) countdownParams.set("shadowBlur", String(config.shadowBlur));
      if (config.shadowOffsetX !== undefined) countdownParams.set("shadowOffsetX", String(config.shadowOffsetX));
      if (config.shadowOffsetY !== undefined) countdownParams.set("shadowOffsetY", String(config.shadowOffsetY));
      
      // Expired State
      if (config.expiredText) countdownParams.set("expiredText", config.expiredText);
      if (config.expiredLabel) countdownParams.set("expiredLabel", config.expiredLabel);
      
      // Timezone
      countdownParams.set("tz", config.tz || config.timezone || "Europe/Ljubljana");
      
      const countdownUrl = `${necigBaseUrl}/countdown?${countdownParams.toString()}`;
      
      return (
        <div style={{ width: "100%", display: "flex", justifyContent: "center", position: "relative" }}>
          <ModuleLabel type="countdown" />
          <div style={{ 
            maxWidth: "600px", 
            width: "100%", 
            margin: "0 auto", 
            backgroundColor: moduleBgColor,
            padding,
            textAlign: "center"
          }}>
            {targetTime ? (
              <img 
                src={countdownUrl} 
                alt="Countdown Timer" 
                style={{ maxWidth: "100%", height: "auto", display: "block", margin: "0 auto" }}
              />
            ) : (
              <div style={{ 
                padding: "40px", 
                backgroundColor: `#${bgColor}`, 
                color: `#${numberColor}`,
                borderRadius: "4px"
              }}>
                <p style={{ margin: 0, fontSize: "14px" }}>Set a target date/time in the settings panel</p>
              </div>
            )}
          </div>
        </div>
      );
    }

    default:
      return <div style={{ padding: "20px", textAlign: "center", color: "#999" }}>Unknown module type</div>;
  }
}

const defaultUtmConfig: UtmConfig = {
  enabled: false,
  globalUtm: {
    utm_source: "",
    utm_medium: "",
    utm_campaign: "",
    utm_content: "",
    utm_term: "",
  },
  linkUtms: [],
};

const dynamicFieldOptions = [
  { value: "productName", label: "Product Name" },
  { value: "sectionTitle", label: "Section Title" },
  { value: "buttonText", label: "Button Text" },
  { value: "templateName", label: "Template Name" },
];

function UtmSettingsPanel({
  utmConfig,
  templateId,
  templateName,
  onUpdate,
}: {
  utmConfig: UtmConfig;
  templateId: string;
  templateName: string;
  onUpdate: (config: UtmConfig) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [linksExpanded, setLinksExpanded] = useState(false);
  const { toast } = useToast();

  const { data: templateLinks = [], refetch: refetchLinks, isLoading: linksLoading } = useQuery<{ linkId: string; linkUrl: string; linkLabel: string; }[]>({
    queryKey: ["/api/email-builder/templates", templateId, "links"],
    enabled: !!templateId && linksExpanded,
  });

  const updateGlobalUtm = (key: string, value: string) => {
    onUpdate({
      ...utmConfig,
      globalUtm: { ...utmConfig.globalUtm, [key]: value },
    });
  };

  const updateLinkUtm = (linkId: string, params: UtmParameter[]) => {
    const existingIndex = utmConfig.linkUtms.findIndex(l => l.linkId === linkId);
    const link = templateLinks.find(l => l.linkId === linkId);
    
    let newLinkUtms: LinkUtmConfig[];
    if (existingIndex >= 0) {
      newLinkUtms = utmConfig.linkUtms.map((l, i) =>
        i === existingIndex ? { ...l, utmParams: params } : l
      );
    } else {
      newLinkUtms = [...utmConfig.linkUtms, {
        linkId,
        linkUrl: link?.linkUrl || "",
        linkLabel: link?.linkLabel || "",
        utmParams: params,
      }];
    }
    
    onUpdate({ ...utmConfig, linkUtms: newLinkUtms });
  };

  const addUtmParamToLink = (linkId: string) => {
    const existing = utmConfig.linkUtms.find(l => l.linkId === linkId);
    const params = existing?.utmParams || [];
    const newParam: UtmParameter = { key: "utm_content", value: "", source: "manual" };
    updateLinkUtm(linkId, [...params, newParam]);
  };

  const removeUtmParamFromLink = (linkId: string, paramIndex: number) => {
    const existing = utmConfig.linkUtms.find(l => l.linkId === linkId);
    if (!existing) return;
    const params = existing.utmParams.filter((_, i) => i !== paramIndex);
    updateLinkUtm(linkId, params);
  };

  const updateUtmParam = (linkId: string, paramIndex: number, updates: Partial<UtmParameter>) => {
    const existing = utmConfig.linkUtms.find(l => l.linkId === linkId);
    if (!existing) return;
    const params = existing.utmParams.map((p, i) =>
      i === paramIndex ? { ...p, ...updates } : p
    );
    updateLinkUtm(linkId, params);
  };

  return (
    <div className="border rounded-lg bg-gray-50">
      <button
        className="w-full p-3 flex items-center justify-between text-left hover:bg-gray-100"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4 text-gray-500" />
          <span className="font-medium text-sm">UTM Parameters</span>
          {utmConfig.enabled && (
            <Badge variant="secondary" className="text-xs bg-green-100 text-green-700">Active</Badge>
          )}
        </div>
        {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </button>
      
      {expanded && (
        <div className="p-3 pt-0 space-y-4 border-t">
          <div className="flex items-center gap-2">
            <Checkbox
              id="utm-enabled"
              checked={utmConfig.enabled}
              onCheckedChange={(checked) => onUpdate({ ...utmConfig, enabled: !!checked })}
            />
            <Label htmlFor="utm-enabled" className="text-sm cursor-pointer">Enable UTM tracking</Label>
          </div>

          {utmConfig.enabled && (
            <>
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-gray-500 uppercase">Global UTM (applies to all links)</h4>
                <div className="grid gap-2">
                  <div>
                    <Label className="text-xs">utm_source</Label>
                    <Input
                      value={utmConfig.globalUtm.utm_source}
                      onChange={(e) => updateGlobalUtm("utm_source", e.target.value)}
                      placeholder="e.g., newsletter"
                      className="h-8 text-sm"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">utm_medium</Label>
                    <Input
                      value={utmConfig.globalUtm.utm_medium}
                      onChange={(e) => updateGlobalUtm("utm_medium", e.target.value)}
                      placeholder="e.g., email"
                      className="h-8 text-sm"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">utm_campaign</Label>
                    <Input
                      value={utmConfig.globalUtm.utm_campaign}
                      onChange={(e) => updateGlobalUtm("utm_campaign", e.target.value)}
                      placeholder="e.g., spring-sale"
                      className="h-8 text-sm"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">utm_content</Label>
                    <Input
                      value={utmConfig.globalUtm.utm_content}
                      onChange={(e) => updateGlobalUtm("utm_content", e.target.value)}
                      placeholder="e.g., header-cta"
                      className="h-8 text-sm"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">utm_term</Label>
                    <Input
                      value={utmConfig.globalUtm.utm_term}
                      onChange={(e) => updateGlobalUtm("utm_term", e.target.value)}
                      placeholder="Optional keyword"
                      className="h-8 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <button
                  className="w-full flex items-center justify-between text-left"
                  onClick={() => setLinksExpanded(!linksExpanded)}
                >
                  <h4 className="text-xs font-semibold text-gray-500 uppercase">Per-Link UTM Overrides</h4>
                  <div className="flex items-center gap-1">
                    {linksExpanded && (
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); refetchLinks(); }}>
                        <RefreshCw className={`h-3 w-3 ${linksLoading ? 'animate-spin' : ''}`} />
                      </Button>
                    )}
                    {linksExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  </div>
                </button>

                {linksExpanded && (
                  <div className="space-y-3">
                    {linksLoading ? (
                      <div className="text-center py-4 text-sm text-gray-500">Loading links...</div>
                    ) : templateLinks.length === 0 ? (
                      <div className="text-center py-4 text-sm text-gray-500">No links found in template. Add buttons or links to modules first.</div>
                    ) : (
                      templateLinks.map((link) => {
                        const linkUtm = utmConfig.linkUtms.find(l => l.linkId === link.linkId);
                        return (
                          <div key={link.linkId} className="border rounded p-2 bg-white">
                            <div className="flex items-center gap-2 mb-2">
                              <ExternalLink className="h-3 w-3 text-gray-400" />
                              <span className="text-xs font-medium truncate flex-1">{link.linkLabel}</span>
                            </div>
                            <div className="text-xs text-gray-400 truncate mb-2">{link.linkUrl}</div>
                            
                            {linkUtm?.utmParams.map((param, idx) => (
                              <div key={idx} className="flex gap-1 mb-1">
                                <Select
                                  value={param.key}
                                  onValueChange={(v) => updateUtmParam(link.linkId, idx, { key: v })}
                                >
                                  <SelectTrigger className="h-7 text-xs flex-1">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="utm_source">utm_source</SelectItem>
                                    <SelectItem value="utm_medium">utm_medium</SelectItem>
                                    <SelectItem value="utm_campaign">utm_campaign</SelectItem>
                                    <SelectItem value="utm_content">utm_content</SelectItem>
                                    <SelectItem value="utm_term">utm_term</SelectItem>
                                  </SelectContent>
                                </Select>
                                <Select
                                  value={param.source}
                                  onValueChange={(v) => updateUtmParam(link.linkId, idx, { source: v as "manual" | "dynamic" })}
                                >
                                  <SelectTrigger className="h-7 text-xs w-24">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="manual">Manual</SelectItem>
                                    <SelectItem value="dynamic">Dynamic</SelectItem>
                                  </SelectContent>
                                </Select>
                                {param.source === "manual" ? (
                                  <Input
                                    value={param.value}
                                    onChange={(e) => updateUtmParam(link.linkId, idx, { value: e.target.value })}
                                    className="h-7 text-xs flex-1"
                                    placeholder="Value"
                                  />
                                ) : (
                                  <Select
                                    value={param.dynamicField || ""}
                                    onValueChange={(v) => updateUtmParam(link.linkId, idx, { dynamicField: v })}
                                  >
                                    <SelectTrigger className="h-7 text-xs flex-1">
                                      <SelectValue placeholder="Select field" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {dynamicFieldOptions.map(opt => (
                                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  onClick={() => removeUtmParamFromLink(link.linkId, idx)}
                                >
                                  <X className="h-3 w-3" />
                                </Button>
                              </div>
                            ))}
                            
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 text-xs w-full mt-1"
                              onClick={() => addUtmParamToLink(link.linkId)}
                            >
                              <Plus className="h-3 w-3 mr-1" /> Add Override
                            </Button>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ModuleSettingsPanel({ 
  instance, 
  onUpdate,
  onClose,
  selectedLanguage,
  onLanguageContentUpdate,
  onSwitchModule,
  availableModules
}: { 
  instance: ModuleInstance; 
  onUpdate: (config: Record<string, any>) => void;
  onClose: () => void;
  selectedLanguage: SupportedLanguage;
  onLanguageContentUpdate: (moduleId: string, language: SupportedLanguage, content: LanguageContent) => void;
  onSwitchModule?: (instanceId: string, newModuleId: string) => void;
  availableModules?: EmailModule[];
}) {
  const { toast } = useToast();
  const config = { ...instance.module.config, ...instance.config };
  const moduleType = instance.module.type;
  const [isSaving, setIsSaving] = useState(false);
  const isReusable = isReusableModuleType(moduleType);
  
  const moduleLanguages = (instance.module.languages || {}) as Record<SupportedLanguage, LanguageContent | undefined>;
  const serverLangContent = moduleLanguages[selectedLanguage] || { htmlTemplate: "", linkPrefix: "" };
  
  const [localLinkPrefix, setLocalLinkPrefix] = useState(serverLangContent.linkPrefix || "");
  const [localHtmlTemplate, setLocalHtmlTemplate] = useState(serverLangContent.htmlTemplate || "");
  const [hasLocalChanges, setHasLocalChanges] = useState(false);
  
  useEffect(() => {
    setLocalLinkPrefix(serverLangContent.linkPrefix || "");
    setLocalHtmlTemplate(serverLangContent.htmlTemplate || "");
    setHasLocalChanges(false);
  }, [selectedLanguage, instance.module._id, serverLangContent.linkPrefix, serverLangContent.htmlTemplate]);

  const updateField = (key: string, value: any) => {
    onUpdate({ ...instance.config, [key]: value });
  };

  const handleSaveLanguageContent = async () => {
    setIsSaving(true);
    try {
      await onLanguageContentUpdate(instance.module._id, selectedLanguage, {
        htmlTemplate: localHtmlTemplate,
        linkPrefix: localLinkPrefix
      });
      setHasLocalChanges(false);
      toast({ title: `${languageLabels[selectedLanguage]} content saved` });
    } catch (error) {
      toast({ title: "Failed to save", variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  // Get available variants for this module type
  const typeVariants = availableModules?.filter(m => m.type === moduleType) || [];

  return (
    <div className="w-80 bg-white border-l shadow-lg overflow-y-auto">
      <div className="p-4 border-b flex items-center justify-between sticky top-0 bg-white z-10">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold">{moduleTypeLabels[moduleType]} Settings</h3>
          {isReusable && (
            <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">Locked</span>
          )}
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="p-4 space-y-4">
        {/* For reusable modules, show variant selector first */}
        {isReusable && typeVariants.length > 0 && onSwitchModule && (
          <div className="border-b pb-4 mb-4">
            <Label className="text-sm font-medium">Select Variant</Label>
            <p className="text-xs text-gray-500 mb-2">
              This module is managed in the Module Library. Content cannot be edited here.
            </p>
            <Select
              value={instance.module._id}
              onValueChange={(newModuleId) => onSwitchModule(instance.instanceId, newModuleId)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select a variant" />
              </SelectTrigger>
              <SelectContent>
                {typeVariants.map((variant) => (
                  <SelectItem key={variant._id} value={variant._id}>
                    {variant.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-blue-600 mt-2">
              <a href="/email-builder/global-modules" className="hover:underline flex items-center gap-1">
                <ExternalLink className="h-3 w-3" /> Manage in Global Modules
              </a>
            </p>
          </div>
        )}

        {/* For reusable modules, hide all config editing - they are managed in Module Library */}
        {isReusable && (
          <div className="text-sm text-gray-500 bg-gray-50 p-3 rounded border">
            <p className="font-medium text-gray-700 mb-1">Centrally Managed</p>
            <p>Header and Footer modules are managed in the Module Library to ensure brand consistency. Use the selector above to switch variants.</p>
          </div>
        )}

        {!isReusable && moduleType === "hero" && (
          <div className="space-y-4">
            {/* Background Mode */}
            <div>
              <Label className="font-semibold">Background Mode</Label>
              <Select
                value={config.backgroundMode || "color"}
                onValueChange={(v) => updateField("backgroundMode", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="color">Solid Color</SelectItem>
                  <SelectItem value="image">Background Image</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            {/* Color settings when background mode is color */}
            {(!config.backgroundMode || config.backgroundMode === "color") && (
              <ColorPickerWithTransparent
                label="Background Color"
                value={config.backgroundColor}
                onChange={(v) => updateField("backgroundColor", v)}
                defaultColor="#ffffff"
              />
            )}
            
            {/* Image settings when background mode is image */}
            {config.backgroundMode === "image" && (
              <>
                <div>
                  <Label>Background Image</Label>
                  <div className="mt-2">
                    <InlineImageEditor
                      imageUrl={config.heroImage || ""}
                      width={100}
                      widthUnit="%"
                      alignment="center"
                      altText=""
                      linkUrl=""
                      onSave={(url) => updateField("heroImage", url)}
                      onSettingsChange={() => {}}
                    />
                  </div>
                  {config.heroImage && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2 w-full"
                      onClick={() => updateField("heroImage", "")}
                    >
                      Remove Image
                    </Button>
                  )}
                </div>
                <div>
                  <ColorPickerWithTransparent
                    label="Fallback Background Color"
                    value={config.backgroundColor}
                    onChange={(v) => updateField("backgroundColor", v)}
                    defaultColor="#1E3A5F"
                  />
                  <p className="text-xs text-gray-500 mt-1">Shows while image loads or if it fails</p>
                </div>
                <div>
                  <Label>Image Height</Label>
                  <Input
                    value={config.imageHeight || "400px"}
                    onChange={(e) => updateField("imageHeight", e.target.value)}
                    placeholder="400px"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="showOverlay"
                    checked={config.showOverlay || false}
                    onChange={(e) => updateField("showOverlay", e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="showOverlay">Add Dark Overlay</Label>
                </div>
                {config.showOverlay && (
                  <div>
                    <Label>Overlay Color</Label>
                    <Input
                      value={config.overlayColor || "rgba(0,0,0,0.4)"}
                      onChange={(e) => updateField("overlayColor", e.target.value)}
                      placeholder="rgba(0,0,0,0.4)"
                    />
                  </div>
                )}
              </>
            )}
            
            {/* Content Vertical Position */}
            <div>
              <Label className="font-semibold">Vertical Position</Label>
              <Select
                value={config.verticalAlign || "center"}
                onValueChange={(v) => updateField("verticalAlign", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="top">Top</SelectItem>
                  <SelectItem value="center">Center</SelectItem>
                  <SelectItem value="bottom">Bottom</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            <hr className="my-4 border-gray-200" />
            
            {/* Component Toggles */}
            <div>
              <Label className="font-semibold mb-2 block">Enable Components</Label>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="showTags"
                    checked={config.showTags || false}
                    onChange={(e) => updateField("showTags", e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="showTags" className="text-sm">Tags</Label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="showTitle"
                    checked={config.showTitle !== false}
                    onChange={(e) => updateField("showTitle", e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="showTitle" className="text-sm">Title</Label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="showSubtitle"
                    checked={config.showSubtitle !== false}
                    onChange={(e) => updateField("showSubtitle", e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="showSubtitle" className="text-sm">Subtitle</Label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="showCounter"
                    checked={config.showCounter || false}
                    onChange={(e) => updateField("showCounter", e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="showCounter" className="text-sm">Counter</Label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="showButton"
                    checked={config.showButton !== false}
                    onChange={(e) => updateField("showButton", e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="showButton" className="text-sm">Primary Button</Label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="showSecondaryButton"
                    checked={config.showSecondaryButton || false}
                    onChange={(e) => updateField("showSecondaryButton", e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="showSecondaryButton" className="text-sm">Secondary Button</Label>
                </div>
              </div>
            </div>
            
            <hr className="my-4 border-gray-200" />
            
            {/* Component Settings Accordions - only show enabled components */}
            <Accordion type="multiple" className="w-full">
              {/* Tags Settings */}
              {config.showTags && (
                <AccordionItem value="tags">
                  <AccordionTrigger className="text-sm font-semibold py-2">Tags Settings</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3">
                      <ColorPickerWithTransparent
                        label="Tag Background Color"
                        value={config.tagBgColor}
                        onChange={(v) => updateField("tagBgColor", v)}
                        defaultColor="#1E3A5F"
                      />
                      <ColorPickerWithTransparent
                        label="Tag Text Color"
                        value={config.tagTextColor}
                        onChange={(v) => updateField("tagTextColor", v)}
                        defaultColor="#ffffff"
                      />
                      <FontFamilySelect
                        label="Font Family"
                        value={config.tagFontFamily}
                        onChange={(v) => updateField("tagFontFamily", v)}
                      />
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}
              
              {/* Title Settings */}
              {config.showTitle !== false && (
                <AccordionItem value="title">
                  <AccordionTrigger className="text-sm font-semibold py-2">Title Settings</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3">
                      <ColorPickerWithTransparent
                        label="Title Color"
                        value={config.titleColor}
                        onChange={(v) => updateField("titleColor", v)}
                        defaultColor="#1E3A5F"
                      />
                      <FontFamilySelect
                        label="Font Family"
                        value={config.titleFontFamily}
                        onChange={(v) => updateField("titleFontFamily", v)}
                      />
                      <div>
                        <Label className="text-xs">Font Size</Label>
                        <Input
                          value={config.titleFontSize || "36px"}
                          onChange={(e) => updateField("titleFontSize", e.target.value)}
                          placeholder="36px"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Text Alignment</Label>
                        <Select
                          value={config.titleTextAlign || "center"}
                          onValueChange={(v) => updateField("titleTextAlign", v)}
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
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}
              
              {/* Subtitle Settings */}
              {config.showSubtitle !== false && (
                <AccordionItem value="subtitle">
                  <AccordionTrigger className="text-sm font-semibold py-2">Subtitle Settings</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3">
                      <ColorPickerWithTransparent
                        label="Subtitle Color"
                        value={config.subtitleColor}
                        onChange={(v) => updateField("subtitleColor", v)}
                        defaultColor="#4B5563"
                      />
                      <FontFamilySelect
                        label="Font Family"
                        value={config.subtitleFontFamily}
                        onChange={(v) => updateField("subtitleFontFamily", v)}
                      />
                      <div>
                        <Label className="text-xs">Font Size</Label>
                        <Input
                          value={config.subtitleFontSize || "16px"}
                          onChange={(e) => updateField("subtitleFontSize", e.target.value)}
                          placeholder="16px"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Text Alignment</Label>
                        <Select
                          value={config.subtitleTextAlign || "center"}
                          onValueChange={(v) => updateField("subtitleTextAlign", v)}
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
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}
              
              {/* Counter Settings - Full NECIG Parameters */}
              {config.showCounter && (
                <AccordionItem value="counter">
                  <AccordionTrigger className="text-sm font-semibold py-2">Counter Settings (NECIG)</AccordionTrigger>
                  <AccordionContent>
                    <Accordion type="multiple" defaultValue={["counter-basic"]} className="w-full space-y-2">
                      {/* Basic Settings */}
                      <AccordionItem value="counter-basic" className="border rounded-lg">
                        <AccordionTrigger className="px-3 py-2 hover:no-underline text-xs font-semibold">Basic</AccordionTrigger>
                        <AccordionContent className="px-3 pb-3 space-y-3">
                          <div>
                            <Label className="text-xs">Countdown End Date & Time *</Label>
                            <Input
                              type="datetime-local"
                              value={config.counterEndDate || ""}
                              onChange={(e) => updateField("counterEndDate", e.target.value)}
                              className="mt-1"
                            />
                            <p className="text-xs text-gray-500 mt-1">When should the countdown end?</p>
                          </div>
                          <div>
                            <Label className="text-xs">Timezone</Label>
                            <Select
                              value={config.counterTimezone || "Europe/Ljubljana"}
                              onValueChange={(v) => updateField("counterTimezone", v)}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Europe/Ljubljana">Slovenia (Ljubljana)</SelectItem>
                                <SelectItem value="Europe/Zagreb">Croatia (Zagreb)</SelectItem>
                                <SelectItem value="Europe/Sarajevo">Bosnia (Sarajevo)</SelectItem>
                                <SelectItem value="Europe/Belgrade">Serbia (Belgrade)</SelectItem>
                                <SelectItem value="Europe/Skopje">Macedonia (Skopje)</SelectItem>
                                <SelectItem value="Europe/Budapest">Hungary (Budapest)</SelectItem>
                                <SelectItem value="Europe/Bucharest">Romania (Bucharest)</SelectItem>
                                <SelectItem value="Europe/Sofia">Bulgaria (Sofia)</SelectItem>
                                <SelectItem value="Europe/Vienna">Austria (Vienna)</SelectItem>
                                <SelectItem value="Europe/Berlin">Germany (Berlin)</SelectItem>
                                <SelectItem value="UTC">UTC</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </AccordionContent>
                      </AccordionItem>

                      {/* Dimensions */}
                      <AccordionItem value="counter-dimensions" className="border rounded-lg">
                        <AccordionTrigger className="px-3 py-2 hover:no-underline text-xs font-semibold">Dimensions</AccordionTrigger>
                        <AccordionContent className="px-3 pb-3 space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">Width (px)</Label>
                              <Input
                                type="number"
                                min={100}
                                max={600}
                                value={config.counterWidth || 400}
                                onChange={(e) => updateField("counterWidth", parseInt(e.target.value) || 400)}
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Height (px)</Label>
                              <Input
                                type="number"
                                min={40}
                                max={200}
                                value={config.counterHeight || 80}
                                onChange={(e) => updateField("counterHeight", parseInt(e.target.value) || 80)}
                              />
                            </div>
                          </div>
                          <div>
                            <Label className="text-xs">Bottom Margin</Label>
                            <Input
                              value={config.counterMarginBottom || "24px"}
                              onChange={(e) => updateField("counterMarginBottom", e.target.value)}
                              placeholder="24px"
                            />
                          </div>
                        </AccordionContent>
                      </AccordionItem>

                      {/* Colors */}
                      <AccordionItem value="counter-colors" className="border rounded-lg">
                        <AccordionTrigger className="px-3 py-2 hover:no-underline text-xs font-semibold">Colors</AccordionTrigger>
                        <AccordionContent className="px-3 pb-3 space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">Background</Label>
                              <div className="flex items-center gap-1">
                                <Input
                                  type="color"
                                  value={`#${(config.counterBgColor || "transparent").replace("#", "").replace("transparent", "ffffff")}`}
                                  onChange={(e) => updateField("counterBgColor", e.target.value.replace("#", ""))}
                                  className="h-8 w-12"
                                />
                                <Button 
                                  variant="outline" 
                                  size="sm"
                                  className="text-xs h-8"
                                  onClick={() => updateField("counterBgColor", "transparent")}
                                >
                                  Transparent
                                </Button>
                              </div>
                            </div>
                            <div>
                              <Label className="text-xs">Number Color</Label>
                              <Input
                                type="color"
                                value={`#${(config.counterNumberColor || "1E3A5F").replace("#", "")}`}
                                onChange={(e) => updateField("counterNumberColor", e.target.value.replace("#", ""))}
                                className="h-8"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">Label Color</Label>
                              <Input
                                type="color"
                                value={`#${(config.counterLabelColor || "6B7280").replace("#", "")}`}
                                onChange={(e) => updateField("counterLabelColor", e.target.value.replace("#", ""))}
                                className="h-8"
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Separator Color</Label>
                              <Input
                                type="color"
                                value={`#${(config.counterSeparatorColor || config.counterNumberColor || "1E3A5F").replace("#", "")}`}
                                onChange={(e) => updateField("counterSeparatorColor", e.target.value.replace("#", ""))}
                                className="h-8"
                              />
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>

                      {/* Typography - Numbers */}
                      <AccordionItem value="counter-typography" className="border rounded-lg">
                        <AccordionTrigger className="px-3 py-2 hover:no-underline text-xs font-semibold">Typography - Numbers</AccordionTrigger>
                        <AccordionContent className="px-3 pb-3 space-y-3">
                          <div>
                            <Label className="text-xs">Font</Label>
                            <Select
                              value={config.counterFont || "BebasNeue"}
                              onValueChange={(v) => updateField("counterFont", v)}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="BebasNeue">Bebas Neue</SelectItem>
                                <SelectItem value="TTNormsPro-Bold">TT Norms Pro Bold</SelectItem>
                                <SelectItem value="TTNormsPro-Medium">TT Norms Pro Medium</SelectItem>
                                <SelectItem value="TTNormsPro-Regular">TT Norms Pro Regular</SelectItem>
                                <SelectItem value="Arial">Arial</SelectItem>
                                <SelectItem value="Helvetica">Helvetica</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">Font Size (px)</Label>
                              <Input
                                type="number"
                                min={16}
                                max={100}
                                value={config.counterFontSize || 36}
                                onChange={(e) => updateField("counterFontSize", parseInt(e.target.value) || 36)}
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Font Weight</Label>
                              <Select
                                value={config.counterFontWeight || "normal"}
                                onValueChange={(v) => updateField("counterFontWeight", v)}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="normal">Normal</SelectItem>
                                  <SelectItem value="bold">Bold</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>

                      {/* Typography - Labels */}
                      <AccordionItem value="counter-labels" className="border rounded-lg">
                        <AccordionTrigger className="px-3 py-2 hover:no-underline text-xs font-semibold">Typography - Labels</AccordionTrigger>
                        <AccordionContent className="px-3 pb-3 space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">Label Style</Label>
                              <Select
                                value={config.counterLabelStyle || "below"}
                                onValueChange={(v) => updateField("counterLabelStyle", v)}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="below">Below Numbers</SelectItem>
                                  <SelectItem value="above">Above Numbers</SelectItem>
                                  <SelectItem value="none">Hidden</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label className="text-xs">Label Case</Label>
                              <Select
                                value={config.counterLabelCase || "uppercase"}
                                onValueChange={(v) => updateField("counterLabelCase", v)}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="uppercase">UPPERCASE</SelectItem>
                                  <SelectItem value="lowercase">lowercase</SelectItem>
                                  <SelectItem value="capitalize">Capitalize</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">Days Label</Label>
                              <Input
                                value={config.counterLabelDays || "DAYS"}
                                onChange={(e) => updateField("counterLabelDays", e.target.value)}
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Hours Label</Label>
                              <Input
                                value={config.counterLabelHours || "HOURS"}
                                onChange={(e) => updateField("counterLabelHours", e.target.value)}
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">Minutes Label</Label>
                              <Input
                                value={config.counterLabelMin || "MIN"}
                                onChange={(e) => updateField("counterLabelMin", e.target.value)}
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Seconds Label</Label>
                              <Input
                                value={config.counterLabelSec || "SEC"}
                                onChange={(e) => updateField("counterLabelSec", e.target.value)}
                              />
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>

                      {/* Separator */}
                      <AccordionItem value="counter-separator" className="border rounded-lg">
                        <AccordionTrigger className="px-3 py-2 hover:no-underline text-xs font-semibold">Separator</AccordionTrigger>
                        <AccordionContent className="px-3 pb-3 space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">Separator Character</Label>
                              <Input
                                value={config.counterSeparator || ":"}
                                onChange={(e) => updateField("counterSeparator", e.target.value)}
                                maxLength={3}
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Spacing (px)</Label>
                              <Input
                                type="number"
                                min={0}
                                max={50}
                                value={config.counterSpacing || 0}
                                onChange={(e) => updateField("counterSpacing", parseInt(e.target.value) || 0)}
                              />
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>

                      {/* Units Visibility */}
                      <AccordionItem value="counter-visibility" className="border rounded-lg">
                        <AccordionTrigger className="px-3 py-2 hover:no-underline text-xs font-semibold">Units Visibility</AccordionTrigger>
                        <AccordionContent className="px-3 pb-3 space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                id="counterShowDays"
                                checked={config.counterShowDays !== false}
                                onChange={(e) => updateField("counterShowDays", e.target.checked)}
                                className="h-4 w-4"
                              />
                              <Label htmlFor="counterShowDays" className="text-xs">Show Days</Label>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                id="counterShowHours"
                                checked={config.counterShowHours !== false}
                                onChange={(e) => updateField("counterShowHours", e.target.checked)}
                                className="h-4 w-4"
                              />
                              <Label htmlFor="counterShowHours" className="text-xs">Show Hours</Label>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                id="counterShowMinutes"
                                checked={config.counterShowMinutes !== false}
                                onChange={(e) => updateField("counterShowMinutes", e.target.checked)}
                                className="h-4 w-4"
                              />
                              <Label htmlFor="counterShowMinutes" className="text-xs">Show Minutes</Label>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                id="counterShowSeconds"
                                checked={config.counterShowSeconds !== false}
                                onChange={(e) => updateField("counterShowSeconds", e.target.checked)}
                                className="h-4 w-4"
                              />
                              <Label htmlFor="counterShowSeconds" className="text-xs">Show Seconds</Label>
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>

                      {/* Expired State */}
                      <AccordionItem value="counter-expired" className="border rounded-lg">
                        <AccordionTrigger className="px-3 py-2 hover:no-underline text-xs font-semibold">Expired State</AccordionTrigger>
                        <AccordionContent className="px-3 pb-3 space-y-3">
                          <div>
                            <Label className="text-xs">Expired Text</Label>
                            <Input
                              value={config.counterExpiredText || "00:00:00:00"}
                              onChange={(e) => updateField("counterExpiredText", e.target.value)}
                              placeholder="00:00:00:00"
                            />
                          </div>
                          <div>
                            <Label className="text-xs">Expired Label</Label>
                            <Input
                              value={config.counterExpiredLabel || "EXPIRED"}
                              onChange={(e) => updateField("counterExpiredLabel", e.target.value)}
                              placeholder="EXPIRED"
                            />
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </AccordionContent>
                </AccordionItem>
              )}
              
              {/* Primary Button Settings */}
              {config.showButton !== false && (
                <AccordionItem value="primaryButton">
                  <AccordionTrigger className="text-sm font-semibold py-2">Primary Button Settings</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs">Button URL</Label>
                        <Input
                          value={config.buttonUrl || "#"}
                          onChange={(e) => updateField("buttonUrl", e.target.value)}
                          placeholder="https://..."
                        />
                      </div>
                      <ColorPickerWithTransparent
                        label="Button Color"
                        value={config.buttonBgColor}
                        onChange={(v) => updateField("buttonBgColor", v)}
                        defaultColor="#1E3A5F"
                      />
                      <ColorPickerWithTransparent
                        label="Text Color"
                        value={config.buttonTextColor}
                        onChange={(v) => updateField("buttonTextColor", v)}
                        defaultColor="#ffffff"
                      />
                      <ColorPickerWithTransparent
                        label="Border Color"
                        value={config.buttonBorderColor}
                        onChange={(v) => updateField("buttonBorderColor", v)}
                        defaultColor="#1E3A5F"
                      />
                      <FontFamilySelect
                        label="Font Family"
                        value={config.buttonFontFamily}
                        onChange={(v) => updateField("buttonFontFamily", v)}
                      />
                      <div>
                        <Label className="text-xs">Border Radius (px)</Label>
                        <Input
                          type="number"
                          min="0"
                          max="50"
                          value={parseInt(config.buttonBorderRadius || "4") || 0}
                          onChange={(e) => updateField("buttonBorderRadius", `${e.target.value}px`)}
                          className="mt-1"
                        />
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}
              
              {/* Secondary Button Settings */}
              {config.showSecondaryButton && (
                <AccordionItem value="secondaryButton">
                  <AccordionTrigger className="text-sm font-semibold py-2">Secondary Button Settings</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs">Button URL</Label>
                        <Input
                          value={config.secondaryButtonUrl || "#"}
                          onChange={(e) => updateField("secondaryButtonUrl", e.target.value)}
                          placeholder="https://..."
                        />
                      </div>
                      <ColorPickerWithTransparent
                        label="Button Color"
                        value={config.secondaryButtonBgColor}
                        onChange={(v) => updateField("secondaryButtonBgColor", v)}
                        defaultColor="transparent"
                      />
                      <ColorPickerWithTransparent
                        label="Text Color"
                        value={config.secondaryButtonTextColor}
                        onChange={(v) => updateField("secondaryButtonTextColor", v)}
                        defaultColor="#1E3A5F"
                      />
                      <ColorPickerWithTransparent
                        label="Border Color"
                        value={config.secondaryButtonBorderColor}
                        onChange={(v) => updateField("secondaryButtonBorderColor", v)}
                        defaultColor="#1E3A5F"
                      />
                      <FontFamilySelect
                        label="Font Family"
                        value={config.secondaryButtonFontFamily}
                        onChange={(v) => updateField("secondaryButtonFontFamily", v)}
                      />
                      <div>
                        <Label className="text-xs">Border Radius (px)</Label>
                        <Input
                          type="number"
                          min="0"
                          max="50"
                          value={parseInt(config.secondaryButtonBorderRadius || "4") || 0}
                          onChange={(e) => updateField("secondaryButtonBorderRadius", `${e.target.value}px`)}
                          className="mt-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="secondaryButtonBorder"
                          checked={config.secondaryButtonBorder !== false}
                          onChange={(e) => updateField("secondaryButtonBorder", e.target.checked)}
                          className="h-4 w-4"
                        />
                        <Label htmlFor="secondaryButtonBorder" className="text-sm">Show Border</Label>
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}
            </Accordion>
          </div>
        )}

        {!isReusable && moduleType === "text" && (
          <>
            <div>
              <Label>Style Variant</Label>
              <Select
                value={config.style || "simple"}
                onValueChange={(v) => updateField("style", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="simple">Simple - Plain text block</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <ColorPickerWithTransparent
              label="Background Color"
              value={config.contentBgColor}
              onChange={(v) => updateField("contentBgColor", v)}
              defaultColor="#ffffff"
            />
            <ColorPickerWithTransparent
              label="Text Color"
              value={config.contentTextColor}
              onChange={(v) => updateField("contentTextColor", v)}
              defaultColor="#333333"
            />
            <div>
              <Label>Text Size</Label>
              <Select
                value={config.textSize || "16px"}
                onValueChange={(v) => updateField("textSize", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="12px">Small (12px)</SelectItem>
                  <SelectItem value="14px">Medium (14px)</SelectItem>
                  <SelectItem value="16px">Regular (16px)</SelectItem>
                  <SelectItem value="18px">Large (18px)</SelectItem>
                  <SelectItem value="20px">X-Large (20px)</SelectItem>
                  <SelectItem value="24px">XX-Large (24px)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Text Position</Label>
              <Select
                value={config.textPosition || "left"}
                onValueChange={(v) => updateField("textPosition", v)}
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
              <Label>Font Family</Label>
              <Select
                value={config.fontFamily || "TTRegular"}
                onValueChange={(v) => updateField("fontFamily", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TTRegular">TT Norms Pro Regular</SelectItem>
                  <SelectItem value="TTMedium">TT Norms Pro Medium</SelectItem>
                  <SelectItem value="TTBold">TT Norms Pro Bold</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs font-medium">Desktop Padding</Label>
              <div className="grid grid-cols-4 gap-1 mt-1">
                <div>
                  <Label className="text-[10px] text-gray-500">Top</Label>
                  <Input
                    type="number"
                    min="0"
                    value={parseInt(config.desktopPaddingTop || "20") || 0}
                    onChange={(e) => updateField("desktopPaddingTop", `${e.target.value}px`)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-gray-500">Right</Label>
                  <Input
                    type="number"
                    min="0"
                    value={parseInt(config.desktopPaddingRight || "0") || 0}
                    onChange={(e) => updateField("desktopPaddingRight", `${e.target.value}px`)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-gray-500">Bottom</Label>
                  <Input
                    type="number"
                    min="0"
                    value={parseInt(config.desktopPaddingBottom || "20") || 0}
                    onChange={(e) => updateField("desktopPaddingBottom", `${e.target.value}px`)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-gray-500">Left</Label>
                  <Input
                    type="number"
                    min="0"
                    value={parseInt(config.desktopPaddingLeft || "0") || 0}
                    onChange={(e) => updateField("desktopPaddingLeft", `${e.target.value}px`)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium">Mobile Padding</Label>
              <div className="grid grid-cols-4 gap-1 mt-1">
                <div>
                  <Label className="text-[10px] text-gray-500">Top</Label>
                  <Input
                    type="number"
                    min="0"
                    value={parseInt(config.mobilePaddingTop || "16") || 0}
                    onChange={(e) => updateField("mobilePaddingTop", `${e.target.value}px`)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-gray-500">Right</Label>
                  <Input
                    type="number"
                    min="0"
                    value={parseInt(config.mobilePaddingRight || "0") || 0}
                    onChange={(e) => updateField("mobilePaddingRight", `${e.target.value}px`)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-gray-500">Bottom</Label>
                  <Input
                    type="number"
                    min="0"
                    value={parseInt(config.mobilePaddingBottom || "16") || 0}
                    onChange={(e) => updateField("mobilePaddingBottom", `${e.target.value}px`)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-gray-500">Left</Label>
                  <Input
                    type="number"
                    min="0"
                    value={parseInt(config.mobilePaddingLeft || "0") || 0}
                    onChange={(e) => updateField("mobilePaddingLeft", `${e.target.value}px`)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {!isReusable && moduleType === "button" && (
          <div>
            <Label>Style Variant</Label>
            <Select
              value={config.style || "regular"}
              onValueChange={(v) => updateField("style", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="regular">Regular</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {!isReusable && moduleType === "image" && (
          <div>
            <Label>Style Variant</Label>
            <Select
              value={config.style || "regular"}
              onValueChange={(v) => updateField("style", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="regular">Regular</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}



        {!isReusable && moduleType === "two-column" && (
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

        {!isReusable && moduleType === "products" && (
          <ProductGridSettings config={config} updateField={updateField} />
        )}

        {!isReusable && moduleType === "spacer" && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Desktop Height (px)</Label>
              <Input
                type="number"
                min={1}
                max={500}
                value={parseInt(config.height) || 30}
                onChange={(e) => updateField("height", `${e.target.value}px`)}
              />
            </div>
            <div>
              <Label>Mobile Height (px)</Label>
              <Input
                type="number"
                min={1}
                max={500}
                value={parseInt(config.mobileHeight) || 20}
                onChange={(e) => updateField("mobileHeight", `${e.target.value}px`)}
              />
            </div>
          </div>
        )}

        {!isReusable && moduleType === "button" && (
          <>
            <ColorPickerWithTransparent
              label="Module Background"
              value={config.moduleBgColor}
              onChange={(v) => updateField("moduleBgColor", v)}
              defaultColor="#ffffff"
            />
            <div>
              <Label>Button Background Color</Label>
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
              <Label>Button Text Color</Label>
              <div className="flex gap-2">
                <Input
                  type="color"
                  value={config.buttonTextColor || "#ffffff"}
                  onChange={(e) => updateField("buttonTextColor", e.target.value)}
                  className="w-12 h-10 p-1"
                />
                <Input
                  value={config.buttonTextColor || "#ffffff"}
                  onChange={(e) => updateField("buttonTextColor", e.target.value)}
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
              <Label>Border Radius (px)</Label>
              <Input
                type="number"
                min={0}
                max={50}
                value={parseInt(config.borderRadius || "4") || 0}
                onChange={(e) => updateField("borderRadius", `${e.target.value}px`)}
              />
            </div>
            <div className="space-y-2">
              <Label>Button Padding (inside)</Label>
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <Label className="text-xs text-gray-500">Top</Label>
                  <Input
                    type="number"
                    min={0}
                    max={50}
                    value={parseInt(config.buttonPaddingTop || "14") || 0}
                    onChange={(e) => updateField("buttonPaddingTop", `${e.target.value}px`)}
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500">Right</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={parseInt(config.buttonPaddingRight || "32") || 0}
                    onChange={(e) => updateField("buttonPaddingRight", `${e.target.value}px`)}
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500">Bottom</Label>
                  <Input
                    type="number"
                    min={0}
                    max={50}
                    value={parseInt(config.buttonPaddingBottom || "14") || 0}
                    onChange={(e) => updateField("buttonPaddingBottom", `${e.target.value}px`)}
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500">Left</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={parseInt(config.buttonPaddingLeft || "32") || 0}
                    onChange={(e) => updateField("buttonPaddingLeft", `${e.target.value}px`)}
                  />
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Container Padding</Label>
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <Label className="text-xs text-gray-500">Top</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={parseInt(config.containerPaddingTop || "20") || 0}
                    onChange={(e) => updateField("containerPaddingTop", `${e.target.value}px`)}
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500">Right</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={parseInt(config.containerPaddingRight || "20") || 0}
                    onChange={(e) => updateField("containerPaddingRight", `${e.target.value}px`)}
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500">Bottom</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={parseInt(config.containerPaddingBottom || "20") || 0}
                    onChange={(e) => updateField("containerPaddingBottom", `${e.target.value}px`)}
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500">Left</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={parseInt(config.containerPaddingLeft || "20") || 0}
                    onChange={(e) => updateField("containerPaddingLeft", `${e.target.value}px`)}
                  />
                </div>
              </div>
            </div>
            <div>
              <Label>Font Family</Label>
              <Select
                value={config.fontFamily || "TTNormsProMedium, Arial, sans-serif"}
                onValueChange={(v) => updateField("fontFamily", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TTNormsProRegular, Arial, sans-serif">TT Norms Pro Regular</SelectItem>
                  <SelectItem value="TTNormsProMedium, Arial, sans-serif">TT Norms Pro Medium</SelectItem>
                  <SelectItem value="TTNormsProBold, Arial, sans-serif">TT Norms Pro Bold</SelectItem>
                  <SelectItem value="Arial, Helvetica, sans-serif">Arial</SelectItem>
                  <SelectItem value="Georgia, serif">Georgia</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Font Size (px)</Label>
              <Input
                type="number"
                min={10}
                max={24}
                value={parseInt(config.fontSize || "14") || 14}
                onChange={(e) => updateField("fontSize", `${e.target.value}px`)}
              />
            </div>
          </>
        )}

        {!isReusable && moduleType === "image" && (
          <>
            <div>
              <Label className="text-xs font-medium text-gray-500 uppercase tracking-wide">Desktop Padding</Label>
              <div className="grid grid-cols-4 gap-2 mt-1">
                <div>
                  <Label className="text-xs">Top</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.paddingTop !== undefined ? parseInt(config.paddingTop) : 20}
                    onChange={(e) => updateField("paddingTop", e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Right</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.paddingRight !== undefined ? parseInt(config.paddingRight) : 20}
                    onChange={(e) => updateField("paddingRight", e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Bottom</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.paddingBottom !== undefined ? parseInt(config.paddingBottom) : 20}
                    onChange={(e) => updateField("paddingBottom", e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Left</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.paddingLeft !== undefined ? parseInt(config.paddingLeft) : 20}
                    onChange={(e) => updateField("paddingLeft", e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium text-gray-500 uppercase tracking-wide">Mobile Padding</Label>
              <div className="grid grid-cols-4 gap-2 mt-1">
                <div>
                  <Label className="text-xs">Top</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.mobilePaddingTop !== undefined ? parseInt(config.mobilePaddingTop) : 10}
                    onChange={(e) => updateField("mobilePaddingTop", e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Right</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.mobilePaddingRight !== undefined ? parseInt(config.mobilePaddingRight) : 10}
                    onChange={(e) => updateField("mobilePaddingRight", e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Bottom</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.mobilePaddingBottom !== undefined ? parseInt(config.mobilePaddingBottom) : 10}
                    onChange={(e) => updateField("mobilePaddingBottom", e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Left</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.mobilePaddingLeft !== undefined ? parseInt(config.mobilePaddingLeft) : 10}
                    onChange={(e) => updateField("mobilePaddingLeft", e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div>
              <Label>Image Width (%)</Label>
              <Input
                type="number"
                min={10}
                max={100}
                value={parseInt(config.imageWidth) || 100}
                onChange={(e) => updateField("imageWidth", e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Desktop Height (px)</Label>
                <Input
                  type="number"
                  min={50}
                  max={1000}
                  value={parseInt(config.desktopHeight) || 400}
                  onChange={(e) => updateField("desktopHeight", e.target.value)}
                />
              </div>
              <div>
                <Label>Mobile Height (px)</Label>
                <Input
                  type="number"
                  min={50}
                  max={800}
                  value={parseInt(config.mobileHeight) || 300}
                  onChange={(e) => updateField("mobileHeight", e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label>Alignment</Label>
              <Select
                value={config.imageAlignment || "center"}
                onValueChange={(v) => updateField("imageAlignment", v)}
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
              <Label>Image Position</Label>
              <Select
                value={config.imagePosition || "center"}
                onValueChange={(v) => updateField("imagePosition", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="top">Top</SelectItem>
                  <SelectItem value="center">Center</SelectItem>
                  <SelectItem value="bottom">Bottom</SelectItem>
                  <SelectItem value="left">Left</SelectItem>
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

        {/* Countdown Timer Settings - NECIG Parameters */}
        {!isReusable && moduleType === "countdown" && (
          <Accordion type="multiple" defaultValue={["basic", "dimensions"]} className="w-full space-y-2">
            {/* Basic Settings */}
            <AccordionItem value="basic" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Basic Settings</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div>
                  <Label>Target Date/Time *</Label>
                  <Input
                    type="datetime-local"
                    value={config.targetTime || ""}
                    onChange={(e) => updateField("targetTime", e.target.value)}
                  />
                  <p className="text-xs text-gray-500 mt-1">When should the countdown end?</p>
                </div>
                <div>
                  <Label>Timezone</Label>
                  <Select
                    value={config.tz || config.timezone || "Europe/Ljubljana"}
                    onValueChange={(v) => updateField("tz", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Europe/Ljubljana">Slovenia (Ljubljana)</SelectItem>
                      <SelectItem value="Europe/Zagreb">Croatia (Zagreb)</SelectItem>
                      <SelectItem value="Europe/Sarajevo">Bosnia & Herzegovina (Sarajevo)</SelectItem>
                      <SelectItem value="Europe/Belgrade">Serbia (Belgrade)</SelectItem>
                      <SelectItem value="Europe/Podgorica">Montenegro (Podgorica)</SelectItem>
                      <SelectItem value="Europe/Skopje">North Macedonia (Skopje)</SelectItem>
                      <SelectItem value="Europe/Tirane">Albania (Tirane)</SelectItem>
                      <SelectItem value="Europe/Budapest">Hungary (Budapest)</SelectItem>
                      <SelectItem value="Europe/Bucharest">Romania (Bucharest)</SelectItem>
                      <SelectItem value="Europe/Sofia">Bulgaria (Sofia)</SelectItem>
                      <SelectItem value="Europe/Vienna">Austria (Vienna)</SelectItem>
                      <SelectItem value="Europe/Bratislava">Slovakia (Bratislava)</SelectItem>
                      <SelectItem value="Europe/Prague">Czech Republic (Prague)</SelectItem>
                      <SelectItem value="Europe/Warsaw">Poland (Warsaw)</SelectItem>
                      <SelectItem value="Europe/Berlin">Germany (Berlin)</SelectItem>
                      <SelectItem value="Europe/Paris">France (Paris)</SelectItem>
                      <SelectItem value="Europe/London">UK (London)</SelectItem>
                      <SelectItem value="UTC">UTC</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Container Background</Label>
                  <Input
                    type="color"
                    value={config.backgroundColor || "#ffffff"}
                    onChange={(e) => updateField("backgroundColor", e.target.value)}
                    className="h-10"
                  />
                </div>
                <div>
                  <Label>Link URL (optional)</Label>
                  <Input
                    value={config.linkUrl || ""}
                    onChange={(e) => updateField("linkUrl", e.target.value)}
                    placeholder="https://..."
                  />
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Dimensions */}
            <AccordionItem value="dimensions" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Dimensions</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Width (px)</Label>
                    <Input
                      type="number"
                      min={100}
                      max={600}
                      value={config.width || 600}
                      onChange={(e) => updateField("width", parseInt(e.target.value) || 600)}
                    />
                  </div>
                  <div>
                    <Label>Height (px)</Label>
                    <Input
                      type="number"
                      min={40}
                      max={300}
                      value={config.height || 120}
                      onChange={(e) => updateField("height", parseInt(e.target.value) || 120)}
                    />
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Colors */}
            <AccordionItem value="colors" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Colors</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Background (bg)</Label>
                    <Input
                      type="color"
                      value={`#${(config.bg || "000000").replace("#", "")}`}
                      onChange={(e) => updateField("bg", e.target.value.replace("#", ""))}
                      className="h-10"
                    />
                  </div>
                  <div>
                    <Label>Number Color</Label>
                    <Input
                      type="color"
                      value={`#${(config.color || "ffffff").replace("#", "")}`}
                      onChange={(e) => updateField("color", e.target.value.replace("#", ""))}
                      className="h-10"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Label Color</Label>
                    <Input
                      type="color"
                      value={`#${(config.labelColor || config.color || "ffffff").replace("#", "")}`}
                      onChange={(e) => updateField("labelColor", e.target.value.replace("#", ""))}
                      className="h-10"
                    />
                  </div>
                  <div>
                    <Label>Separator Color</Label>
                    <Input
                      type="color"
                      value={`#${(config.separatorColor || config.color || "ffffff").replace("#", "")}`}
                      onChange={(e) => updateField("separatorColor", e.target.value.replace("#", ""))}
                      className="h-10"
                    />
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Typography - Numbers */}
            <AccordionItem value="typography-numbers" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Typography - Numbers</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div>
                  <Label>Font</Label>
                  <Select
                    value={config.font || "BebasNeue"}
                    onValueChange={(v) => updateField("font", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BebasNeue">Bebas Neue</SelectItem>
                      <SelectItem value="TTNormsPro-Bold">TT Norms Pro Bold</SelectItem>
                      <SelectItem value="TTNormsPro-Medium">TT Norms Pro Medium</SelectItem>
                      <SelectItem value="TTNormsPro-Regular">TT Norms Pro Regular</SelectItem>
                      <SelectItem value="Arial">Arial</SelectItem>
                      <SelectItem value="Helvetica">Helvetica</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Font Size (px)</Label>
                    <Input
                      type="number"
                      min={16}
                      max={120}
                      value={config.fontSize || 48}
                      onChange={(e) => updateField("fontSize", parseInt(e.target.value) || 48)}
                    />
                  </div>
                  <div>
                    <Label>Font Weight</Label>
                    <Select
                      value={config.fontWeight || "normal"}
                      onValueChange={(v) => updateField("fontWeight", v)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="normal">Normal</SelectItem>
                        <SelectItem value="bold">Bold</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Typography - Labels */}
            <AccordionItem value="typography-labels" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Typography - Labels</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Label Style</Label>
                    <Select
                      value={config.labelStyle || "below"}
                      onValueChange={(v) => updateField("labelStyle", v)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="below">Below Numbers</SelectItem>
                        <SelectItem value="above">Above Numbers</SelectItem>
                        <SelectItem value="none">Hidden</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Label Case</Label>
                    <Select
                      value={config.labelCase || "uppercase"}
                      onValueChange={(v) => updateField("labelCase", v)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="uppercase">UPPERCASE</SelectItem>
                        <SelectItem value="lowercase">lowercase</SelectItem>
                        <SelectItem value="capitalize">Capitalize</SelectItem>
                        <SelectItem value="none">None</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label>Label Font (optional)</Label>
                  <Select
                    value={config.labelFont || ""}
                    onValueChange={(v) => updateField("labelFont", v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Same as number font" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">Same as number font</SelectItem>
                      <SelectItem value="BebasNeue">Bebas Neue</SelectItem>
                      <SelectItem value="TTNormsPro-Bold">TT Norms Pro Bold</SelectItem>
                      <SelectItem value="TTNormsPro-Medium">TT Norms Pro Medium</SelectItem>
                      <SelectItem value="TTNormsPro-Regular">TT Norms Pro Regular</SelectItem>
                      <SelectItem value="Arial">Arial</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Label Font Size</Label>
                    <Input
                      type="number"
                      min={8}
                      max={48}
                      value={config.labelFontSize || ""}
                      onChange={(e) => updateField("labelFontSize", e.target.value ? parseInt(e.target.value) : "")}
                      placeholder="Auto"
                    />
                    <p className="text-xs text-gray-400">Leave empty for auto</p>
                  </div>
                  <div>
                    <Label>Label Gap (px)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={30}
                      value={config.labelGap || 5}
                      onChange={(e) => updateField("labelGap", parseInt(e.target.value) || 5)}
                    />
                  </div>
                </div>
                <div>
                  <Label>Labels (comma-separated)</Label>
                  <Input
                    value={config.labels || "Days,Hrs,Mins,Secs"}
                    onChange={(e) => updateField("labels", e.target.value)}
                    placeholder="Days,Hrs,Mins,Secs"
                  />
                  <p className="text-xs text-gray-400 mt-1">Default labels for all units</p>
                </div>
                <div className="border-t pt-3">
                  <Label className="text-xs font-medium text-gray-500 uppercase">Individual Label Overrides</Label>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <div>
                      <Label className="text-xs">Days Label</Label>
                      <Input
                        value={config.labelDays || ""}
                        onChange={(e) => updateField("labelDays", e.target.value)}
                        placeholder="Days"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Hours Label</Label>
                      <Input
                        value={config.labelHours || ""}
                        onChange={(e) => updateField("labelHours", e.target.value)}
                        placeholder="Hrs"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Minutes Label</Label>
                      <Input
                        value={config.labelMinutes || ""}
                        onChange={(e) => updateField("labelMinutes", e.target.value)}
                        placeholder="Mins"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Seconds Label</Label>
                      <Input
                        value={config.labelSeconds || ""}
                        onChange={(e) => updateField("labelSeconds", e.target.value)}
                        placeholder="Secs"
                      />
                    </div>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Separator */}
            <AccordionItem value="separator" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Separator</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Separator Character</Label>
                    <Input
                      value={config.separator || ":"}
                      onChange={(e) => updateField("separator", e.target.value)}
                      placeholder=":"
                      maxLength={3}
                    />
                  </div>
                  <div>
                    <Label>Separator Font</Label>
                    <Select
                      value={config.separatorFont || ""}
                      onValueChange={(v) => updateField("separatorFont", v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Same as number" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">Same as number font</SelectItem>
                        <SelectItem value="BebasNeue">Bebas Neue</SelectItem>
                        <SelectItem value="TTNormsPro-Bold">TT Norms Pro Bold</SelectItem>
                        <SelectItem value="Arial">Arial</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Layout */}
            <AccordionItem value="layout" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Layout</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label>Spacing (px)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={config.spacing || 0}
                      onChange={(e) => updateField("spacing", parseInt(e.target.value) || 0)}
                    />
                    <p className="text-xs text-gray-400">Between units</p>
                  </div>
                  <div>
                    <Label>Padding X (px)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={config.paddingX || 0}
                      onChange={(e) => updateField("paddingX", parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <div>
                    <Label>Padding Y (px)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={config.paddingY || 0}
                      onChange={(e) => updateField("paddingY", parseInt(e.target.value) || 0)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Horizontal Align</Label>
                    <Select
                      value={config.align || "center"}
                      onValueChange={(v) => updateField("align", v)}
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
                    <Label>Vertical Align</Label>
                    <Select
                      value={config.verticalAlign || "middle"}
                      onValueChange={(v) => updateField("verticalAlign", v)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="top">Top</SelectItem>
                        <SelectItem value="middle">Middle</SelectItem>
                        <SelectItem value="bottom">Bottom</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Units Visibility */}
            <AccordionItem value="visibility" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Units Visibility</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="showDays"
                      checked={config.showDays !== false}
                      onChange={(e) => updateField("showDays", e.target.checked)}
                      className="h-4 w-4"
                    />
                    <Label htmlFor="showDays" className="text-sm">Show Days</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="showHours"
                      checked={config.showHours !== false}
                      onChange={(e) => updateField("showHours", e.target.checked)}
                      className="h-4 w-4"
                    />
                    <Label htmlFor="showHours" className="text-sm">Show Hours</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="showMinutes"
                      checked={config.showMinutes !== false}
                      onChange={(e) => updateField("showMinutes", e.target.checked)}
                      className="h-4 w-4"
                    />
                    <Label htmlFor="showMinutes" className="text-sm">Show Minutes</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="showSeconds"
                      checked={config.showSeconds !== false}
                      onChange={(e) => updateField("showSeconds", e.target.checked)}
                      className="h-4 w-4"
                    />
                    <Label htmlFor="showSeconds" className="text-sm">Show Seconds</Label>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Number Formatting */}
            <AccordionItem value="formatting" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Number Formatting</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="padNumbers"
                    checked={config.padNumbers !== false}
                    onChange={(e) => updateField("padNumbers", e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="padNumbers" className="text-sm">Pad with Leading Zeros</Label>
                </div>
                <div>
                  <Label>Minimum Digits</Label>
                  <Input
                    type="number"
                    min={1}
                    max={4}
                    value={config.minDigits || 2}
                    onChange={(e) => updateField("minDigits", parseInt(e.target.value) || 2)}
                  />
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Animation */}
            <AccordionItem value="animation" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Animation</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Frames</Label>
                    <Input
                      type="number"
                      min={1}
                      max={60}
                      value={config.frames || 30}
                      onChange={(e) => updateField("frames", parseInt(e.target.value) || 30)}
                    />
                    <p className="text-xs text-gray-400">Animation frames</p>
                  </div>
                  <div>
                    <Label>Frame Delay (ms)</Label>
                    <Input
                      type="number"
                      min={100}
                      max={5000}
                      step={100}
                      value={config.frameDelay || 1000}
                      onChange={(e) => updateField("frameDelay", parseInt(e.target.value) || 1000)}
                    />
                    <p className="text-xs text-gray-400">Delay between frames</p>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Shadow Effects */}
            <AccordionItem value="shadow" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Shadow Effects</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div>
                  <Label>Shadow Color</Label>
                  <div className="flex gap-2 items-center">
                    <Input
                      type="color"
                      value={`#${(config.shadowColor || "000000").replace("#", "")}`}
                      onChange={(e) => updateField("shadowColor", e.target.value.replace("#", ""))}
                      className="h-10 w-20"
                    />
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => updateField("shadowColor", "")}
                    >
                      Clear
                    </Button>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">Leave empty for no shadow</p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label>Blur</Label>
                    <Input
                      type="number"
                      min={0}
                      max={20}
                      value={config.shadowBlur || 0}
                      onChange={(e) => updateField("shadowBlur", parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <div>
                    <Label>Offset X</Label>
                    <Input
                      type="number"
                      min={-20}
                      max={20}
                      value={config.shadowOffsetX || 0}
                      onChange={(e) => updateField("shadowOffsetX", parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <div>
                    <Label>Offset Y</Label>
                    <Input
                      type="number"
                      min={-20}
                      max={20}
                      value={config.shadowOffsetY || 0}
                      onChange={(e) => updateField("shadowOffsetY", parseInt(e.target.value) || 0)}
                    />
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Expired State */}
            <AccordionItem value="expired" className="border rounded-lg">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-semibold">Expired State</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-3">
                <div>
                  <Label>Expired Text</Label>
                  <Input
                    value={config.expiredText || "00:00:00:00"}
                    onChange={(e) => updateField("expiredText", e.target.value)}
                    placeholder="00:00:00:00"
                  />
                  <p className="text-xs text-gray-400 mt-1">Shown when countdown reaches zero</p>
                </div>
                <div>
                  <Label>Expired Label</Label>
                  <Input
                    value={config.expiredLabel || "EXPIRED"}
                    onChange={(e) => updateField("expiredLabel", e.target.value)}
                    placeholder="EXPIRED"
                  />
                  <p className="text-xs text-gray-400 mt-1">Leave empty to hide label</p>
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        )}

        {/* Global Settings */}
        {!isReusable && moduleType === "hero" && (
          <Accordion type="single" collapsible className="border rounded-lg mt-4">
            <AccordionItem value="global" className="border-0">
              <AccordionTrigger className="px-3 py-2 hover:no-underline">
                <span className="text-sm font-medium">Global Settings</span>
              </AccordionTrigger>
              <AccordionContent className="px-3 pb-3 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Desktop Padding (px)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={parseInt(config.globalPaddingSize || "40") || 0}
                      onChange={(e) => updateField("globalPaddingSize", `${e.target.value}px`)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Mobile Padding (px)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={parseInt(config.globalMobilePaddingSize || "20") || 0}
                      onChange={(e) => updateField("globalMobilePaddingSize", `${e.target.value}px`)}
                      className="mt-1"
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Padding Color</Label>
                  <ColorPickerWithTransparent
                    value={config.globalPaddingColor || "transparent"}
                    onChange={(v) => updateField("globalPaddingColor", v)}
                  />
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        )}

        <details className="border rounded-lg mt-4">
          <summary className="p-3 bg-blue-50 cursor-pointer flex items-center gap-2 text-sm font-medium text-blue-800 rounded-lg">
            <Globe className="h-4 w-4" />
            {languageLabels[selectedLanguage]} Translation
          </summary>
          <div className="p-3 space-y-3">
            <div>
              <Label className="text-xs">Link Prefix</Label>
              <Input
                value={localLinkPrefix}
                onChange={(e) => { setLocalLinkPrefix(e.target.value); setHasLocalChanges(true); }}
                placeholder="https://www.example.com"
                className="mt-1 text-xs"
              />
            </div>
            
            <div>
              <Label className="text-xs">Translated HTML</Label>
              <textarea
                value={localHtmlTemplate}
                onChange={(e) => { setLocalHtmlTemplate(e.target.value); setHasLocalChanges(true); }}
                placeholder="Use Translate button in toolbar..."
                className="w-full mt-1 p-2 text-xs border rounded-md min-h-[80px] font-mono"
              />
            </div>
            
            {hasLocalChanges && (
              <Button
                size="sm"
                onClick={handleSaveLanguageContent}
                disabled={isSaving}
                className="w-full"
              >
                {isSaving ? (
                  <><Loader2 className="h-3 w-3 mr-1 animate-spin" /> Saving...</>
                ) : (
                  <><Save className="h-3 w-3 mr-1" /> Save Changes</>
                )}
              </Button>
            )}
          </div>
        </details>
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
  const [utmConfig, setUtmConfig] = useState<UtmConfig>(defaultUtmConfig);
  const [modules, setModulesState] = useState<ModuleInstance[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [addModuleOpen, setAddModuleOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedLanguage>("sl");
  const [previewKey, setPreviewKey] = useState(0);
  const [previewHtml, setPreviewHtml] = useState<string>("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [translateDialogOpen, setTranslateDialogOpen] = useState(false);
  const [selectedTranslateLanguages, setSelectedTranslateLanguages] = useState<SupportedLanguage[]>([]);
  const [isTranslatingAll, setIsTranslatingAll] = useState(false);
  const [translationProgress, setTranslationProgress] = useState({ current: 0, total: 0, language: "" });
  const [languageVersions, setLanguageVersionsState] = useState<Partial<Record<SupportedLanguage, LanguageVersion>>>({});
  const [perLanguageModules, setPerLanguageModulesState] = useState<Partial<Record<SupportedLanguage, ModuleInstance[]>>>({});
  
  // Use refs to track latest state for save mutation (avoids stale closure issues)
  const languageVersionsRef = useRef(languageVersions);
  const perLanguageModulesRef = useRef(perLanguageModules);
  const modulesRef = useRef(modules);
  
  // Wrapper setters that update both state and ref synchronously
  const setLanguageVersions = (value: Partial<Record<SupportedLanguage, LanguageVersion>> | ((prev: Partial<Record<SupportedLanguage, LanguageVersion>>) => Partial<Record<SupportedLanguage, LanguageVersion>>)) => {
    if (typeof value === 'function') {
      setLanguageVersionsState(prev => {
        const newValue = value(prev);
        languageVersionsRef.current = newValue;
        return newValue;
      });
    } else {
      languageVersionsRef.current = value;
      setLanguageVersionsState(value);
    }
  };
  
  const setPerLanguageModules = (value: Partial<Record<SupportedLanguage, ModuleInstance[]>> | ((prev: Partial<Record<SupportedLanguage, ModuleInstance[]>>) => Partial<Record<SupportedLanguage, ModuleInstance[]>>)) => {
    if (typeof value === 'function') {
      setPerLanguageModulesState(prev => {
        const newValue = value(prev);
        perLanguageModulesRef.current = newValue;
        return newValue;
      });
    } else {
      perLanguageModulesRef.current = value;
      setPerLanguageModulesState(value);
    }
  };
  
  // Wrapper setter that updates both state and ref synchronously
  const setModules = (value: ModuleInstance[] | ((prev: ModuleInstance[]) => ModuleInstance[])) => {
    if (typeof value === 'function') {
      setModulesState(prev => {
        const newValue = value(prev);
        modulesRef.current = newValue;
        return newValue;
      });
    } else {
      modulesRef.current = value;
      setModulesState(value);
    }
  };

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

  const { data: countdownConfig } = useQuery<{ configured: boolean; baseUrl: string }>({
    queryKey: ["/api/email-builder/countdown-config"]
  });

  useEffect(() => {
    if (template && availableModules.length > 0) {
      setName(template.name);
      setSubject(template.subject);
      setPreheader(template.preheader);
      setUtmConfig(template.utmConfig || defaultUtmConfig);
      
      // Load language versions from template
      const versions = (template.languageVersions || {}) as Partial<Record<SupportedLanguage, LanguageVersion>>;
      setLanguageVersions(versions);
      
      const moduleMap = new Map(availableModules.map(m => [m._id, m]));
      
      // Load default modules (SL or base)
      const instances: ModuleInstance[] = template.modules
        .map(tm => {
          const mod = moduleMap.get(tm.moduleId);
          if (!mod) return null;
          return { ...tm, module: mod };
        })
        .filter((m): m is ModuleInstance => m !== null)
        .sort((a, b) => a.order - b.order);
      
      setModules(instances);
      
      // Load per-language modules for detached languages
      const langModules: Partial<Record<SupportedLanguage, ModuleInstance[]>> = {};
      for (const lang of supportedLanguages) {
        const langVersion = versions[lang];
        console.log(`[LOAD] ${lang}: isDetached=${langVersion?.isDetached}, modules=${langVersion?.modules?.length}`);
        if (langVersion?.isDetached && langVersion.modules) {
          const langInstances: ModuleInstance[] = langVersion.modules
            .map((tm: any) => {
              const mod = moduleMap.get(tm.moduleId);
              if (!mod) {
                console.log(`[LOAD] ${lang}: Module not found: ${tm.moduleId}`);
                return null;
              }
              return { ...tm, module: mod };
            })
            .filter((m: any): m is ModuleInstance => m !== null)
            .sort((a: ModuleInstance, b: ModuleInstance) => a.order - b.order);
          langModules[lang] = langInstances;
          console.log(`[LOAD] ${lang}: Loaded ${langInstances.length} modules`);
        }
      }
      console.log('[LOAD] Setting perLanguageModules:', Object.keys(langModules));
      setPerLanguageModules(langModules);
    }
  }, [template, availableModules]);

  const fetchPreview = async () => {
    setPreviewLoading(true);
    try {
      // Use refs to get latest state (avoids stale closure in useEffect)
      const currentModules = modulesRef.current;
      const currentPerLangModules = perLanguageModulesRef.current;
      const currentLangVersions = languageVersionsRef.current;

      // Compute current modules (respects detached language state)
      const langVersion = currentLangVersions[selectedLanguage];
      const isDetached = langVersion?.isDetached || false;
      const effectiveModules = isDetached && currentPerLangModules[selectedLanguage]
        ? currentPerLangModules[selectedLanguage]!
        : currentModules;

      const modulesToRender = effectiveModules.length > 0
        ? effectiveModules.map((m, idx) => ({
            moduleId: m.moduleId,
            config: { ...m.module?.config, ...m.config },
            order: idx + 1,
          }))
        : (template?.modules || []).map((m, idx) => ({
            moduleId: m.moduleId,
            config: m.config,
            order: idx + 1,
          }));

      console.log('[PREVIEW] modules ref length:', currentModules.length, 'effective:', effectiveModules.length);
      for (const m of modulesToRender) {
        console.log('[PREVIEW] module:', m.moduleId, 'titleText:', m.config?.titleText, 'keys:', Object.keys(m.config).length);
      }

      const templateData = {
        name,
        modules: modulesToRender,
        globalConfig: template?.globalConfig || { fontFamily: 'Arial, sans-serif', backgroundColor: '#f5f5f5', contentWidth: '600px' },
        preheader,
        utmConfig,
        language: selectedLanguage,
      };
      const response = await fetch('/api/email-builder/templates/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(templateData),
      });
      const html = await response.text();
      setPreviewHtml(html);
    } catch (error) {
      console.error('Failed to fetch preview:', error);
      setPreviewHtml('<p style="color: red; padding: 20px;">Failed to load preview</p>');
    } finally {
      setPreviewLoading(false);
    }
  };

  useEffect(() => {
    if (previewOpen) {
      fetchPreview();
    }
  }, [previewOpen, previewKey, selectedLanguage]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      // Use refs to get latest state values (avoids stale closure issues)
      const currentLanguageVersions = languageVersionsRef.current;
      const currentPerLanguageModules = perLanguageModulesRef.current;
      const currentModulesState = modulesRef.current;
      
      // Check if current language is detached
      const langVersion = currentLanguageVersions[selectedLanguage];
      const isDetached = langVersion?.isDetached || false;
      
      console.log('[SAVE] selectedLanguage:', selectedLanguage);
      console.log('[SAVE] isDetached:', isDetached);
      console.log('[SAVE] currentPerLanguageModules[selectedLanguage]:', currentPerLanguageModules[selectedLanguage]?.length);
      console.log('[SAVE] currentModulesState:', currentModulesState?.length);
      
      if (isDetached && currentPerLanguageModules[selectedLanguage]) {
        // For detached languages: save only metadata to base template, modules to language endpoint
        const baseData = { name, subject, preheader, utmConfig };
        await apiRequest(`/api/email-builder/templates/${id}`, "PATCH", baseData);

        // Save language-specific modules
        const langModules = currentPerLanguageModules[selectedLanguage]!;
        console.log('[SAVE] Saving detached modules:', langModules.length, langModules.map(m => m.module?.name || m.moduleId));
        const langData = {
          modules: langModules.map((m, idx) => ({
            moduleId: m.moduleId,
            instanceId: m.instanceId,
            config: m.config,
            order: idx
          })),
          subject,
          preheader
        };
        await apiRequest(`/api/email-builder/templates/${id}/language/${selectedLanguage}/modules`, "PATCH", langData);
      } else {
        // For linked languages: save everything to base template
        const baseData = {
          name,
          subject,
          preheader,
          utmConfig,
          modules: currentModulesState.map((m, idx) => ({
            moduleId: m.moduleId,
            instanceId: m.instanceId,
            config: m.config,
            order: idx
          }))
        };
        await apiRequest(`/api/email-builder/templates/${id}`, "PATCH", baseData);
      }

      return { success: true };
    },
    onSuccess: () => {
      // Invalidate both the template list and the specific template query
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/templates"] });
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/templates", id] });
      toast({ title: "Template saved successfully" });
      setHasChanges(false);
    },
    onError: (error: any) => {
      toast({ title: "Error saving template", description: error.message, variant: "destructive" });
    }
  });

  // Detach a language to make it independent
  const detachLanguageMutation = useMutation({
    mutationFn: async (language: SupportedLanguage) => {
      const response = await apiRequest(`/api/email-builder/templates/${id}/detach-language`, "POST", { language });
      return { data: await response.json(), language };
    },
    onSuccess: ({ data, language }: { data: EmailTemplate; language: SupportedLanguage }) => {
      // Update local perLanguageModules with a copy of current modules
      setPerLanguageModules(prev => ({
        ...prev,
        [language]: [...modules] // Copy current modules for this language
      }));
      // Update languageVersions to reflect detached state
      setLanguageVersions(prev => ({
        ...prev,
        [language]: { ...prev[language], isDetached: true, modules: modules.map((m, idx) => ({
          moduleId: m.moduleId,
          instanceId: m.instanceId,
          config: m.config,
          order: idx
        })) }
      }));
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/templates", id] });
      toast({ title: `${languageLabels[language]} is now independent`, description: "You can edit this version without affecting other languages" });
    },
    onError: (error: any) => {
      toast({ title: "Error detaching language", description: error.message, variant: "destructive" });
    }
  });

  // Attach a language back to use shared modules
  const attachLanguageMutation = useMutation({
    mutationFn: async (language: SupportedLanguage) => {
      const response = await apiRequest(`/api/email-builder/templates/${id}/attach-language`, "POST", { language });
      return { data: await response.json(), language };
    },
    onSuccess: ({ language }: { data: EmailTemplate; language: SupportedLanguage }) => {
      // Remove per-language modules for this language
      setPerLanguageModules(prev => {
        const updated = { ...prev };
        delete updated[language];
        return updated;
      });
      // Update languageVersions to reflect attached state
      setLanguageVersions(prev => ({
        ...prev,
        [language]: { ...prev[language], isDetached: false, modules: [] }
      }));
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/templates", id] });
      toast({ title: `${languageLabels[language]} is now linked`, description: "This version will use the shared modules" });
    },
    onError: (error: any) => {
      toast({ title: "Error attaching language", description: error.message, variant: "destructive" });
    }
  });

  // Check if current language is detached
  const isCurrentLanguageDetached = languageVersions[selectedLanguage]?.isDetached || false;

  // Get current modules (use per-language if detached, otherwise default)
  const currentModules = isCurrentLanguageDetached && perLanguageModules[selectedLanguage] 
    ? perLanguageModules[selectedLanguage]! 
    : modules;

  // Helper to update modules based on current language context
  const updateCurrentModules = (updater: (prev: ModuleInstance[]) => ModuleInstance[]) => {
    if (isCurrentLanguageDetached) {
      setPerLanguageModules(prev => ({
        ...prev,
        [selectedLanguage]: updater(prev[selectedLanguage] || modules)
      }));
    } else {
      setModules(prev => updater(prev));
    }
    setHasChanges(true);
  };

  const handleTranslateAll = async () => {
    if (selectedTranslateLanguages.length === 0) {
      toast({ title: "Please select at least one language", variant: "destructive" });
      return;
    }

    if (modules.length === 0) {
      toast({ title: "No modules to translate", variant: "destructive" });
      return;
    }

    setIsTranslatingAll(true);
    setTranslationProgress({ current: 1, total: 2, language: "Preparing..." });

    try {
      const modulesData = modules.map(m => ({
        moduleId: m.module._id,
        type: m.module.type,
        config: { ...m.module.config, ...m.config }
      }));

      setTranslationProgress({ current: 1, total: 2, language: "Translating all modules..." });

      const response = await fetch("/api/email-builder/translate-template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modules: modulesData,
          targetLanguages: selectedTranslateLanguages,
          sourceLanguage: "sl"
        })
      });

      if (!response.ok) throw new Error("Translation failed");
      const { translations } = await response.json();

      setTranslationProgress({ current: 2, total: 2, language: "Saving translations..." });

      for (const moduleInstance of modules) {
        const moduleTranslations = translations[moduleInstance.module._id];
        if (!moduleTranslations) continue;

        const currentLanguages = (moduleInstance.module.languages || {}) as Record<SupportedLanguage, LanguageContent | undefined>;
        const updatedLanguages = { ...currentLanguages };

        for (const lang of selectedTranslateLanguages) {
          if (moduleTranslations[lang]) {
            const existingContent = currentLanguages[lang] || { htmlTemplate: "", linkPrefix: "" };
            updatedLanguages[lang] = {
              htmlTemplate: moduleTranslations[lang].htmlTemplate,
              linkPrefix: existingContent.linkPrefix || ""
            };
          }
        }

        await fetch(`/api/email-builder/modules/${moduleInstance.module._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ languages: updatedLanguages })
        });
      }

      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
      toast({ 
        title: "Translation complete", 
        description: `Translated ${modules.length} modules to ${selectedTranslateLanguages.length} language(s)` 
      });
      setTranslateDialogOpen(false);
      setSelectedTranslateLanguages([]);
    } catch (error) {
      toast({ title: "Translation failed", description: String(error), variant: "destructive" });
    } finally {
      setIsTranslatingAll(false);
      setTranslationProgress({ current: 0, total: 0, language: "" });
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (over && active.id !== over.id) {
      updateCurrentModules((items) => {
        const oldIndex = items.findIndex((i) => i.instanceId === active.id);
        const newIndex = items.findIndex((i) => i.instanceId === over.id);
        const reordered = arrayMove(items, oldIndex, newIndex);
        return reordered.map((m, idx) => ({ ...m, order: idx }));
      });
    }
  };

  const addModule = (module: EmailModule) => {
    updateCurrentModules((prev) => {
      const newInstance: ModuleInstance = {
        moduleId: module._id,
        instanceId: nanoid(),
        config: {},
        order: prev.length,
        module
      };
      return [...prev, newInstance];
    });
    setAddModuleOpen(false);
  };

  const removeModule = (instanceId: string) => {
    updateCurrentModules(prev => {
      const filtered = prev.filter(m => m.instanceId !== instanceId);
      return filtered.map((m, idx) => ({ ...m, order: idx }));
    });
    if (selectedModuleId === instanceId) {
      setSelectedModuleId(null);
    }
  };

  const updateModuleConfig = (instanceId: string, config: Record<string, any>) => {
    updateCurrentModules(prev => prev.map(m => 
      m.instanceId === instanceId ? { ...m, config } : m
    ));
  };

  // Switch a module instance to use a different module variant (for reusable modules like header/footer)
  const switchModuleInstance = (instanceId: string, newModuleId: string) => {
    const newModule = availableModules.find(m => m._id === newModuleId);
    if (!newModule) return;
    
    updateCurrentModules(prev => prev.map(m => {
      if (m.instanceId === instanceId) {
        return {
          ...m,
          moduleId: newModuleId,
          module: newModule,
          config: {} // Reset config to use new module's defaults
        };
      }
      return m;
    }));
  };

  const updateModuleLanguageContent = async (moduleId: string, language: SupportedLanguage, content: LanguageContent) => {
    try {
      const response = await apiRequest(`/api/email-builder/modules/${moduleId}`, "PATCH", {
        languages: {
          [language]: content
        }
      });
      if (!response.ok) throw new Error("Failed to update language content");
      
      setModules(modules.map(m => {
        if (m.module._id === moduleId) {
          const updatedModule = {
            ...m.module,
            languages: {
              ...(m.module.languages || {}),
              [language]: content
            }
          } as EmailModule;
          return { ...m, module: updatedModule };
        }
        return m;
      }));
      setHasChanges(true);
      queryClient.invalidateQueries({ queryKey: ["/api/email-builder/modules"] });
    } catch (error) {
      toast({ title: "Failed to update language content", variant: "destructive" });
    }
  };

  const updateModuleLanguageHtml = async (moduleId: string, language: SupportedLanguage, htmlTemplate: string) => {
    const module = modules.find(m => m.module._id === moduleId);
    const existingContent = (module?.module.languages as Record<SupportedLanguage, LanguageContent | undefined>)?.[language] || { htmlTemplate: "", linkPrefix: "" };
    await updateModuleLanguageContent(moduleId, language, {
      htmlTemplate,
      linkPrefix: existingContent.linkPrefix || ""
    });
  };

  const selectedInstance = currentModules.find(m => m.instanceId === selectedModuleId);
  const activeInstance = currentModules.find(m => m.instanceId === activeId);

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
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 border rounded-lg p-1">
            {supportedLanguages.map(lang => {
              const isDetached = languageVersions[lang]?.isDetached;
              return (
                <Button
                  key={lang}
                  size="sm"
                  variant={selectedLanguage === lang ? "default" : "ghost"}
                  onClick={() => setSelectedLanguage(lang)}
                  className={`h-7 px-2 text-xs relative ${isDetached ? "pr-4" : ""}`}
                >
                  {lang.toUpperCase()}
                  {isDetached && (
                    <Unlink className="h-2.5 w-2.5 absolute -top-0.5 -right-0.5 text-orange-500" />
                  )}
                </Button>
              );
            })}
          </div>
          {selectedLanguage !== "sl" && (
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => isCurrentLanguageDetached 
                ? attachLanguageMutation.mutate(selectedLanguage)
                : detachLanguageMutation.mutate(selectedLanguage)
              }
              disabled={detachLanguageMutation.isPending || attachLanguageMutation.isPending}
              className="h-8"
            >
              {isCurrentLanguageDetached ? (
                <>
                  <Link2 className="h-4 w-4 mr-1" /> Link
                </>
              ) : (
                <>
                  <Unlink className="h-4 w-4 mr-1" /> Detach
                </>
              )}
            </Button>
          )}
          <Button variant="outline" onClick={() => setTranslateDialogOpen(true)}>
            <Languages className="h-4 w-4 mr-2" /> Translate
          </Button>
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
            
            <UtmSettingsPanel
              utmConfig={utmConfig}
              templateId={id || ""}
              templateName={name}
              onUpdate={(config) => { setUtmConfig(config); setHasChanges(true); }}
            />
          </div>

          {isCurrentLanguageDetached && (
            <div className="mb-3 p-2 bg-orange-50 border border-orange-200 rounded-lg">
              <div className="flex items-center gap-2 text-orange-700 text-xs">
                <Unlink className="h-3 w-3" />
                <span className="font-medium">{languageLabels[selectedLanguage]} is independent</span>
              </div>
              <p className="text-orange-600 text-xs mt-1">
                Changes here won't affect other languages
              </p>
            </div>
          )}

          <div className="mb-3">
            <Button className="w-full" onClick={() => setAddModuleOpen(true)}>
              <Plus className="h-4 w-4 mr-2" /> Add Module
            </Button>
          </div>

          <div className="space-y-2">
            {currentModules.map((instance) => {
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
                items={currentModules.map(m => m.instanceId)}
                strategy={verticalListSortingStrategy}
              >
                <div className="bg-white shadow-xl rounded-lg overflow-hidden min-h-[400px]">
                  {currentModules.length === 0 ? (
                    <div 
                      className="p-12 text-center text-gray-400 border-2 border-dashed border-gray-200 m-4 rounded-lg cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
                      onClick={() => setAddModuleOpen(true)}
                    >
                      <Plus className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                      <p className="text-lg font-medium">Click to add your first module</p>
                      <p className="text-sm mt-1">Drag modules to reorder them</p>
                    </div>
                  ) : (
                    currentModules.map((instance) => (
                      <SortableModulePreview
                        key={instance.instanceId}
                        instance={instance}
                        onRemove={() => removeModule(instance.instanceId)}
                        onConfigChange={(config) => updateModuleConfig(instance.instanceId, config)}
                        isSelected={selectedModuleId === instance.instanceId}
                        onSelect={() => setSelectedModuleId(instance.instanceId)}
                        selectedLanguage={selectedLanguage}
                        onLanguageUpdate={updateModuleLanguageHtml}
                        necigBaseUrl={countdownConfig?.baseUrl}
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
                      necigBaseUrl={countdownConfig?.baseUrl}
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
            selectedLanguage={selectedLanguage}
            onLanguageContentUpdate={updateModuleLanguageContent}
            onSwitchModule={switchModuleInstance}
            availableModules={availableModules}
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
            {(() => {
              // For reusable module types (header, footer), show only one entry per type
              // Use the default variant or first one available
              const modulesByType = new Map<ModuleType, EmailModule>();
              
              availableModules.forEach((module) => {
                if (reusableModuleTypes.includes(module.type)) {
                  const existing = modulesByType.get(module.type);
                  // Prefer default variant, or keep first one found
                  if (!existing || module.isDefault) {
                    modulesByType.set(module.type, module);
                  }
                } else {
                  // For editable modules, use module ID as key to show each one
                  modulesByType.set(module.type, module);
                }
              });

              // Also ensure all module types are available
              const allTypes: ModuleType[] = ["header", "hero", "text", "two-column", "products", "image", "button", "spacer", "footer"];
              
              return allTypes.map((type) => {
                const module = modulesByType.get(type);
                const Icon = moduleTypeIcons[type] || Square;
                
                // Skip if no module of this type exists
                if (!module && reusableModuleTypes.includes(type)) {
                  return null;
                }
                
                // For types without saved modules, create a placeholder
                const displayModule = module || {
                  _id: `new-${type}`,
                  name: moduleTypeLabels[type],
                  type,
                  config: {},
                  htmlTemplate: "",
                  isDefault: false,
                  isReusable: !reusableModuleTypes.includes(type),
                } as EmailModule;
                
                return (
                  <Card
                    key={type}
                    className="cursor-pointer hover:shadow-md hover:border-blue-300 transition-all"
                    onClick={() => addModule(displayModule)}
                  >
                    <CardContent className="p-4 text-center">
                      <div className="p-3 rounded-lg bg-[#1E3A5F]/10 inline-block mb-2">
                        <Icon className="h-6 w-6 text-[#1E3A5F]" />
                      </div>
                      <p className="font-medium text-sm">{moduleTypeLabels[type]}</p>
                      <p className="text-xs text-gray-500">{type === "two-column" ? "Layout" : type === "products" ? "Products" : ""}</p>
                    </CardContent>
                  </Card>
                );
              }).filter(Boolean);
            })()}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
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
                  variant={previewMode === "desktop" ? "default" : "outline"}
                  onClick={() => { setPreviewMode("desktop"); setPreviewKey(k => k + 1); }}
                >
                  <Monitor className="h-4 w-4 mr-1" /> Desktop
                </Button>
                <Button
                  size="sm"
                  variant={previewMode === "mobile" ? "default" : "outline"}
                  onClick={() => { setPreviewMode("mobile"); setPreviewKey(k => k + 1); }}
                >
                  <Smartphone className="h-4 w-4 mr-1" /> Mobile
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPreviewKey(k => k + 1)}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DialogHeader>
          <div className="flex-1 flex items-center justify-center bg-gray-100 rounded-lg overflow-hidden p-4 min-h-0">
            <div 
              className={`bg-white shadow-lg transition-all duration-300 overflow-auto ${
                previewMode === "mobile" 
                  ? "w-[375px] h-full rounded-[32px] border-[8px] border-gray-800" 
                  : "w-full max-w-[700px] h-full rounded-lg"
              }`}
            >
              {previewLoading ? (
                <div className="flex items-center justify-center h-full min-h-[500px]">
                  <div className="text-gray-500">Loading preview...</div>
                </div>
              ) : previewHtml ? (
                <iframe
                  key={previewKey}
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
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={translateDialogOpen} onOpenChange={(open) => { if (!isTranslatingAll) setTranslateDialogOpen(open); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Languages className="h-5 w-5" /> Translate Template
            </DialogTitle>
            <DialogDescription>
              Select the languages you want to translate all modules to. This will translate the main content to each selected language.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-sm font-medium">Select Languages</Label>
              <div className="grid grid-cols-2 gap-2">
                {supportedLanguages.map(lang => (
                  <label key={lang} className="flex items-center gap-2 p-2 border rounded-lg hover:bg-gray-50 cursor-pointer">
                    <Checkbox
                      checked={selectedTranslateLanguages.includes(lang)}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setSelectedTranslateLanguages([...selectedTranslateLanguages, lang]);
                        } else {
                          setSelectedTranslateLanguages(selectedTranslateLanguages.filter(l => l !== lang));
                        }
                      }}
                      disabled={isTranslatingAll}
                    />
                    <span className="text-sm">{languageLabels[lang]}</span>
                  </label>
                ))}
              </div>
            </div>
            
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedTranslateLanguages([...supportedLanguages])}
                disabled={isTranslatingAll}
              >
                Select All
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedTranslateLanguages([])}
                disabled={isTranslatingAll}
              >
                Clear
              </Button>
            </div>

            {isTranslatingAll && (
              <div className="p-3 bg-blue-50 rounded-lg">
                <div className="flex items-center gap-2 text-sm text-blue-800">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Translating to {translationProgress.language}...</span>
                </div>
                <div className="mt-2 h-2 bg-blue-200 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${(translationProgress.current / translationProgress.total) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-blue-600 mt-1">
                  {translationProgress.current} of {translationProgress.total} translations complete
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setTranslateDialogOpen(false)} disabled={isTranslatingAll}>
                Cancel
              </Button>
              <Button onClick={handleTranslateAll} disabled={isTranslatingAll || selectedTranslateLanguages.length === 0}>
                {isTranslatingAll ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Translating...</>
                ) : (
                  <><Sparkles className="h-4 w-4 mr-2" /> Translate {selectedTranslateLanguages.length > 0 ? `(${selectedTranslateLanguages.length})` : ""}</>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
