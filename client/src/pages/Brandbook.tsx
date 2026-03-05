import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Palette, Type, Maximize, Image, MessageSquare, FileText, Save } from "lucide-react";

interface BrandbookData {
  id: string;
  name: string;
  isActive: boolean;
  colors: Record<string, string>;
  fonts: Record<string, string>;
  spacing: Record<string, string>;
  borderRadius: Record<string, string>;
  shadows: Record<string, string>;
  logos: Record<string, string>;
  brandVoice: {
    tone: string;
    personality: string[];
    doList: string[];
    dontList: string[];
    samplePhrases: string[];
  };
  guidelines: string;
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className="w-10 h-10 rounded-lg border border-gray-200 flex-shrink-0 cursor-pointer"
        style={{ backgroundColor: value }}
        onClick={() => document.getElementById(`color-${label}`)?.click()}
      />
      <div className="flex-1">
        <Label className="text-sm text-gray-600 capitalize">{label}</Label>
        <div className="flex items-center gap-2">
          <Input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-8 text-sm font-mono"
          />
          <input
            id={`color-${label}`}
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-8 h-8 p-0 border-0 cursor-pointer opacity-0 absolute"
          />
        </div>
      </div>
    </div>
  );
}

export default function Brandbook() {
  const { toast } = useToast();
  const [editData, setEditData] = useState<BrandbookData | null>(null);

  const { data, isLoading } = useQuery<{ success: boolean; data: BrandbookData | null }>({
    queryKey: ["/api/brandbook"],
  });

  const brandbook = editData || data?.data;

  const saveMutation = useMutation({
    mutationFn: async (updates: Partial<BrandbookData>) => {
      if (!brandbook?.id) throw new Error("No brandbook");
      const res = await apiRequest(`/api/brandbook/${brandbook.id}`, "PUT", updates);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/brandbook"] });
      setEditData(null);
      toast({ title: "Brandbook saved" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("/api/brandbook", "POST", { name: "New Brandbook" });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/brandbook"] });
      toast({ title: "Brandbook created" });
    },
  });

  if (isLoading) {
    return (
      <div className="p-6">
        <Header title="Brandbook" subtitle="Loading..." />
      </div>
    );
  }

  if (!brandbook) {
    return (
      <div className="p-6">
        <Header title="Brandbook" subtitle="Brand identity and design tokens" />
        <Card className="mt-6">
          <CardContent className="p-12 text-center">
            <Palette className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-600 mb-4">No brandbook configured yet</p>
            <Button onClick={() => createMutation.mutate()}>Create Default Brandbook</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const updateField = (path: string, value: any) => {
    const updated = { ...brandbook } as any;
    const keys = path.split(".");
    let obj = updated;
    for (let i = 0; i < keys.length - 1; i++) {
      obj[keys[i]] = { ...obj[keys[i]] };
      obj = obj[keys[i]];
    }
    obj[keys[keys.length - 1]] = value;
    setEditData(updated);
  };

  const handleSave = () => {
    if (!editData) return;
    saveMutation.mutate(editData);
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <Header title="Brandbook" subtitle={`${brandbook.name} - Brand identity and design tokens`} />
        {editData && (
          <Button onClick={handleSave} disabled={saveMutation.isPending}>
            <Save className="w-4 h-4 mr-2" />
            {saveMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
        )}
      </div>

      <Tabs defaultValue="colors">
        <TabsList className="mb-4">
          <TabsTrigger value="colors"><Palette className="w-4 h-4 mr-1.5" />Colors</TabsTrigger>
          <TabsTrigger value="typography"><Type className="w-4 h-4 mr-1.5" />Typography</TabsTrigger>
          <TabsTrigger value="spacing"><Maximize className="w-4 h-4 mr-1.5" />Spacing</TabsTrigger>
          <TabsTrigger value="logos"><Image className="w-4 h-4 mr-1.5" />Logos</TabsTrigger>
          <TabsTrigger value="voice"><MessageSquare className="w-4 h-4 mr-1.5" />Brand Voice</TabsTrigger>
          <TabsTrigger value="guidelines"><FileText className="w-4 h-4 mr-1.5" />Guidelines</TabsTrigger>
        </TabsList>

        <TabsContent value="colors">
          <Card>
            <CardHeader><CardTitle>Color Palette</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {Object.entries(brandbook.colors || {}).map(([key, value]) => (
                  <ColorInput
                    key={key}
                    label={key}
                    value={value as string}
                    onChange={(v) => updateField(`colors.${key}`, v)}
                  />
                ))}
              </div>
              <div className="mt-6 p-4 bg-gray-50 rounded-lg">
                <p className="text-sm font-medium mb-3">Preview</p>
                <div className="flex gap-2">
                  {Object.entries(brandbook.colors || {}).map(([key, value]) => (
                    <div key={key} className="text-center">
                      <div
                        className="w-16 h-16 rounded-lg shadow-sm border"
                        style={{ backgroundColor: value as string }}
                      />
                      <span className="text-xs text-gray-500 mt-1 block">{key}</span>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="typography">
          <Card>
            <CardHeader><CardTitle>Typography</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {Object.entries(brandbook.fonts || {}).map(([key, value]) => (
                <div key={key}>
                  <Label className="capitalize">{key} Font</Label>
                  <Input
                    value={value as string}
                    onChange={(e) => updateField(`fonts.${key}`, e.target.value)}
                  />
                  <p className="text-sm mt-1" style={{ fontFamily: value as string }}>
                    The quick brown fox jumps over the lazy dog
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="spacing">
          <Card>
            <CardHeader><CardTitle>Spacing & Border Radius</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <p className="font-medium mb-3">Spacing Scale</p>
                  <div className="space-y-3">
                    {Object.entries(brandbook.spacing || {}).map(([key, value]) => (
                      <div key={key} className="flex items-center gap-3">
                        <Label className="w-10 text-sm font-mono">{key}</Label>
                        <Input
                          value={value as string}
                          onChange={(e) => updateField(`spacing.${key}`, e.target.value)}
                          className="w-24 h-8"
                        />
                        <div className="h-4 bg-[#1E3A5F] rounded" style={{ width: value as string }} />
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="font-medium mb-3">Border Radius</p>
                  <div className="space-y-3">
                    {Object.entries(brandbook.borderRadius || {}).map(([key, value]) => (
                      <div key={key} className="flex items-center gap-3">
                        <Label className="w-10 text-sm font-mono">{key}</Label>
                        <Input
                          value={value as string}
                          onChange={(e) => updateField(`borderRadius.${key}`, e.target.value)}
                          className="w-24 h-8"
                        />
                        <div
                          className="w-12 h-12 bg-[#1E3A5F]"
                          style={{ borderRadius: value as string }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="logos">
          <Card>
            <CardHeader><CardTitle>Brand Logos</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {["primary", "secondary", "icon"].map((type) => (
                <div key={type}>
                  <Label className="capitalize">{type} Logo URL</Label>
                  <Input
                    value={(brandbook.logos as any)?.[type] || ""}
                    onChange={(e) => updateField(`logos.${type}`, e.target.value)}
                    placeholder={`https://.../${type}-logo.svg`}
                  />
                  {(brandbook.logos as any)?.[type] && (
                    <img
                      src={(brandbook.logos as any)[type]}
                      alt={`${type} logo`}
                      className="h-16 mt-2 object-contain bg-gray-50 p-2 rounded"
                    />
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="voice">
          <Card>
            <CardHeader><CardTitle>Brand Voice</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Tone</Label>
                <Input
                  value={brandbook.brandVoice?.tone || ""}
                  onChange={(e) => updateField("brandVoice.tone", e.target.value)}
                  placeholder="e.g., professional, friendly, casual"
                />
              </div>
              <div>
                <Label>Personality Traits (one per line)</Label>
                <Textarea
                  value={(brandbook.brandVoice?.personality || []).join("\n")}
                  onChange={(e) => updateField("brandVoice.personality", e.target.value.split("\n").filter(Boolean))}
                  rows={3}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-green-700">Do (one per line)</Label>
                  <Textarea
                    value={(brandbook.brandVoice?.doList || []).join("\n")}
                    onChange={(e) => updateField("brandVoice.doList", e.target.value.split("\n").filter(Boolean))}
                    rows={4}
                    className="border-green-200"
                  />
                </div>
                <div>
                  <Label className="text-red-700">Don't (one per line)</Label>
                  <Textarea
                    value={(brandbook.brandVoice?.dontList || []).join("\n")}
                    onChange={(e) => updateField("brandVoice.dontList", e.target.value.split("\n").filter(Boolean))}
                    rows={4}
                    className="border-red-200"
                  />
                </div>
              </div>
              <div>
                <Label>Sample Phrases (one per line)</Label>
                <Textarea
                  value={(brandbook.brandVoice?.samplePhrases || []).join("\n")}
                  onChange={(e) => updateField("brandVoice.samplePhrases", e.target.value.split("\n").filter(Boolean))}
                  rows={3}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="guidelines">
          <Card>
            <CardHeader><CardTitle>Brand Guidelines (Markdown)</CardTitle></CardHeader>
            <CardContent>
              <Textarea
                value={brandbook.guidelines || ""}
                onChange={(e) => updateField("guidelines", e.target.value)}
                rows={20}
                className="font-mono text-sm"
                placeholder="# Brand Guidelines&#10;&#10;Write your brand guidelines in Markdown..."
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
