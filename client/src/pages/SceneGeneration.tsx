import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { ImagePlus, Loader2, XCircle, ImageIcon } from "lucide-react";

const PRESET_ICONS: Record<string, string> = {
  cafe: "Coffee shop",
  street: "City street",
  park: "Green park",
  beach: "Sandy beach",
  studio: "Photo studio",
  urban: "Urban scene",
  nature: "Nature",
  minimal: "Minimal",
  rooftop: "Rooftop",
  home: "Home interior",
};

interface GeneratedImage {
  id: string;
  status: string;
  resultImageUrl: string | null;
  scenePreset: string | null;
  prompt: string | null;
  processingTimeMs: number | null;
  createdAt: string;
}

export default function SceneGeneration() {
  const { toast } = useToast();
  const [productImageUrl, setProductImageUrl] = useState("");
  const [selectedPreset, setSelectedPreset] = useState<string>("");
  const [customPrompt, setCustomPrompt] = useState("");

  const { data: presetsData } = useQuery<{ success: boolean; data: Record<string, string> }>({
    queryKey: ["/api/ai/scene-presets"],
  });

  const { data: historyData } = useQuery<{ success: boolean; data: GeneratedImage[] }>({
    queryKey: ["/api/ai/generated", "scene"],
    queryFn: async () => {
      const res = await fetch("/api/ai/generated?type=scene&limit=20");
      return res.json();
    },
  });

  const presets = presetsData?.data || {};
  const history = historyData?.data || [];

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("/api/ai/scene-generation", "POST", {
        productImageUrl,
        scenePreset: selectedPreset || undefined,
        prompt: customPrompt || undefined,
      });
      if (!res.ok) throw new Error((await res.json()).error);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ai/generated"] });
      toast({ title: "Scene generated successfully" });
    },
    onError: (err: any) => {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-6">
      <Header title="Scene Generation" subtitle="AI-powered product scene generation" />

      <div className="mt-6 grid grid-cols-12 gap-6">
        {/* Controls */}
        <div className="col-span-12 lg:col-span-5">
          <Card>
            <CardHeader><CardTitle className="text-sm">Configuration</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Product Image URL</Label>
                <Input
                  value={productImageUrl}
                  onChange={(e) => setProductImageUrl(e.target.value)}
                  placeholder="https://...product.jpg"
                />
                {productImageUrl && (
                  <img src={productImageUrl} alt="Product" className="h-32 mt-2 rounded object-contain bg-gray-50 p-2" />
                )}
              </div>

              <div>
                <Label>Scene Preset</Label>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {Object.keys(PRESET_ICONS).map((preset) => (
                    <button
                      key={preset}
                      onClick={() => setSelectedPreset(selectedPreset === preset ? "" : preset)}
                      className={`p-3 rounded-lg border text-left transition text-sm ${
                        selectedPreset === preset
                          ? "border-[#1E3A5F] bg-blue-50 text-[#1E3A5F] font-medium"
                          : "border-gray-200 hover:border-gray-400"
                      }`}
                    >
                      {PRESET_ICONS[preset]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <Label>Custom Prompt (optional)</Label>
                <Textarea
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                  rows={3}
                  placeholder="Additional scene description..."
                />
              </div>

              <Button
                className="w-full"
                onClick={() => generateMutation.mutate()}
                disabled={!productImageUrl || generateMutation.isPending}
              >
                {generateMutation.isPending ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Generating...</>
                ) : (
                  <><ImagePlus className="w-4 h-4 mr-2" />Generate Scene</>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Result + Gallery */}
        <div className="col-span-12 lg:col-span-7">
          {generateMutation.isPending && (
            <Card className="mb-6">
              <CardContent className="p-12 text-center">
                <Loader2 className="w-12 h-12 text-[#1E3A5F] mx-auto mb-4 animate-spin" />
                <p className="text-gray-600">Generating scene...</p>
                <p className="text-xs text-gray-400 mt-1">This may take 30-60 seconds</p>
              </CardContent>
            </Card>
          )}

          {generateMutation.data?.data?.resultImageUrl && (
            <Card className="mb-6">
              <CardHeader><CardTitle className="text-sm">Latest Result</CardTitle></CardHeader>
              <CardContent>
                <img
                  src={generateMutation.data.data.resultImageUrl}
                  alt="Scene result"
                  className="w-full max-h-[500px] object-contain rounded-lg"
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle className="text-sm">Generation History</CardTitle></CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-8">No generations yet</p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {history.map((img) => (
                    <div key={img.id} className="rounded-lg overflow-hidden border">
                      {img.resultImageUrl ? (
                        <img src={img.resultImageUrl} alt="Scene" className="w-full aspect-video object-cover" />
                      ) : (
                        <div className="w-full aspect-video bg-gray-100 flex items-center justify-center">
                          {img.status === "processing" ? (
                            <Loader2 className="w-6 h-6 text-gray-400 animate-spin" />
                          ) : img.status === "failed" ? (
                            <XCircle className="w-6 h-6 text-red-400" />
                          ) : (
                            <ImageIcon className="w-6 h-6 text-gray-400" />
                          )}
                        </div>
                      )}
                      <div className="p-2 flex items-center gap-2">
                        <Badge variant={img.status === "completed" ? "default" : img.status === "failed" ? "destructive" : "secondary"} className="text-xs">
                          {img.status}
                        </Badge>
                        {img.scenePreset && <span className="text-xs text-gray-500 capitalize">{img.scenePreset}</span>}
                        {img.processingTimeMs && (
                          <span className="text-xs text-gray-400 ml-auto">{(img.processingTimeMs / 1000).toFixed(1)}s</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
