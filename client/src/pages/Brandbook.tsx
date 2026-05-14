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
import { Palette, Type, Maximize, MessageSquare, FileText, Save, Camera, Plus, X } from "lucide-react";

interface VisualIdentity {
  photographyStyle: string;
  colorMood: string;
  lighting: string;
  subjectGuidance: string;
  composition: { square: string; portrait: string; story: string; landscape: string };
  palette: Array<{ name: string; hex: string; role?: string }>;
  doList: string[];
  dontList: string[];
}

interface BrandbookData {
  id: string;
  name: string;
  isActive: boolean;
  colors: Record<string, string>;
  fonts: Record<string, string>;
  spacing: Record<string, string>;
  borderRadius: Record<string, string>;
  shadows: Record<string, string>;
  brandVoice: {
    tone: string;
    personality: string[];
    doList: string[];
    dontList: string[];
    samplePhrases: string[];
  };
  guidelines: string;
  visualIdentity?: VisualIdentity;
}

function ListEditor({ items, onChange, placeholder }: { items: string[]; onChange: (next: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState("");
  const addItem = () => {
    const v = draft.trim();
    if (!v) return;
    onChange([...items, v]);
    setDraft("");
  };
  return (
    <div className="space-y-2">
      <ul className="space-y-1">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-2 group">
            <span className="flex-1 text-sm bg-muted/50 rounded px-3 py-1.5">{item}</span>
            <Button variant="ghost" size="sm" className="opacity-0 group-hover:opacity-100" onClick={() => onChange(items.filter((_, idx) => idx !== i))}>
              <X className="w-4 h-4" />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }}
          placeholder={placeholder}
          className="text-sm"
        />
        <Button variant="outline" size="sm" onClick={addItem}>
          <Plus className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-3">
      <label className="relative w-10 h-10 flex-shrink-0 cursor-pointer">
        <div
          className="w-10 h-10 rounded-lg border border-gray-200 shadow-sm"
          style={{ backgroundColor: value }}
        />
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </label>
      <div className="flex-1">
        <Label className="text-sm text-gray-600 capitalize">{label}</Label>
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 text-sm font-mono"
          placeholder="#000000"
        />
      </div>
    </div>
  );
}

export default function Brandbook({ embedded }: { embedded?: boolean } = {}) {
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

  if (isLoading) {
    return (
      <div className="p-6">
        {!embedded && <Header title="Brandbook" subtitle="Loading..." />}
      </div>
    );
  }

  if (!brandbook) {
    return (
      <div className="p-6">
        {!embedded && <Header title="Brandbook" subtitle="Loading..." />}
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
        {!embedded && <Header title="Brandbook" subtitle={`${brandbook.name} - Brand identity and design tokens`} />}
        {editData && (
          <Button onClick={handleSave} disabled={saveMutation.isPending}>
            <Save className="w-4 h-4 mr-2" />
            {saveMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
        )}
      </div>

      <Tabs defaultValue="visual-identity">
        <TabsList className="mb-4">
          <TabsTrigger value="visual-identity"><Camera className="w-4 h-4 mr-1.5" />Visual Identity</TabsTrigger>
          <TabsTrigger value="colors"><Palette className="w-4 h-4 mr-1.5" />Colors</TabsTrigger>
          <TabsTrigger value="typography"><Type className="w-4 h-4 mr-1.5" />Typography</TabsTrigger>
          <TabsTrigger value="spacing"><Maximize className="w-4 h-4 mr-1.5" />Spacing</TabsTrigger>
          <TabsTrigger value="voice"><MessageSquare className="w-4 h-4 mr-1.5" />Brand Voice</TabsTrigger>
          <TabsTrigger value="guidelines"><FileText className="w-4 h-4 mr-1.5" />Guidelines</TabsTrigger>
        </TabsList>

        <TabsContent value="visual-identity">
          <Card>
            <CardHeader>
              <CardTitle>Visual Identity</CardTitle>
              <p className="text-sm text-muted-foreground">Drives every AI-generated image. Be specific — vague inputs produce generic outputs.</p>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <Label>Photography Style</Label>
                <Textarea
                  value={brandbook.visualIdentity?.photographyStyle ?? ""}
                  onChange={(e) => updateField("visualIdentity.photographyStyle", e.target.value)}
                  placeholder="e.g. Modern editorial lifestyle photography. Clean compositions with intentional negative space. Natural lighting."
                  rows={3}
                />
              </div>

              <div>
                <Label>Lighting</Label>
                <Textarea
                  value={brandbook.visualIdentity?.lighting ?? ""}
                  onChange={(e) => updateField("visualIdentity.lighting", e.target.value)}
                  placeholder="e.g. Soft natural daylight, golden hour preferred, no harsh shadows."
                  rows={2}
                />
              </div>

              <div>
                <Label>Color Mood</Label>
                <Textarea
                  value={brandbook.visualIdentity?.colorMood ?? ""}
                  onChange={(e) => updateField("visualIdentity.colorMood", e.target.value)}
                  placeholder="e.g. Warm neutrals, soft earth tones, muted pastels. Avoid neon."
                  rows={2}
                />
              </div>

              <div>
                <Label>Subject Guidance</Label>
                <Textarea
                  value={brandbook.visualIdentity?.subjectGuidance ?? ""}
                  onChange={(e) => updateField("visualIdentity.subjectGuidance", e.target.value)}
                  placeholder="Who or what should appear in images. e.g. Real people in athletic settings, diverse body types and ethnicities."
                  rows={2}
                />
              </div>

              <div>
                <Label className="text-base font-semibold">Composition by Format</Label>
                <p className="text-xs text-muted-foreground mb-3">Format-specific framing rules. Per-platform composition is one of the biggest visible quality wins.</p>
                <div className="space-y-3">
                  {(["square", "portrait", "story", "landscape"] as const).map((fmt) => (
                    <div key={fmt}>
                      <Label className="text-sm capitalize">{fmt}</Label>
                      <Input
                        value={brandbook.visualIdentity?.composition?.[fmt] ?? ""}
                        onChange={(e) => updateField(`visualIdentity.composition.${fmt}`, e.target.value)}
                        placeholder={
                          fmt === "square" ? "e.g. Subject centered, clean negative space, leave room for caption overlay"
                          : fmt === "portrait" ? "e.g. Vertical lifestyle framing, subject off-center, environmental context"
                          : fmt === "story" ? "e.g. 9:16 vertical, bold focal point in upper third, leave bottom for swipe-up"
                          : "e.g. Wide cinematic 16:9, environmental context, eye-level perspective"
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <Label className="text-base font-semibold">Do</Label>
                <p className="text-xs text-muted-foreground mb-2">Positive directives for the image model.</p>
                <ListEditor
                  items={brandbook.visualIdentity?.doList ?? []}
                  onChange={(next) => updateField("visualIdentity.doList", next)}
                  placeholder="e.g. Show genuine emotion"
                />
              </div>

              <div>
                <Label className="text-base font-semibold">Don't</Label>
                <p className="text-xs text-muted-foreground mb-2">Restrictions and what to avoid.</p>
                <ListEditor
                  items={brandbook.visualIdentity?.dontList ?? []}
                  onChange={(next) => updateField("visualIdentity.dontList", next)}
                  placeholder="e.g. No stock photo clichés"
                />
              </div>

              <div>
                <Label className="text-base font-semibold">Image Palette</Label>
                <p className="text-xs text-muted-foreground mb-2">Hex codes the image model should reference. Auto-synced from the Colors tab on save; edit here to differ for image gen specifically.</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {(brandbook.visualIdentity?.palette ?? []).map((entry, i) => (
                    <div key={i} className="flex items-center gap-2 p-2 bg-muted/30 rounded">
                      <div className="w-8 h-8 rounded border" style={{ backgroundColor: entry.hex }} />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{entry.name}</div>
                        <div className="text-xs text-muted-foreground font-mono">{entry.hex}</div>
                      </div>
                      <span className="text-xs text-muted-foreground truncate max-w-[140px]">{entry.role}</span>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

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
                        <div className="h-4 bg-primary rounded" style={{ width: value as string }} />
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
                          className="w-12 h-12 bg-primary"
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
