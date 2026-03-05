import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Shirt, Loader2, ImageIcon, CheckCircle, XCircle } from "lucide-react";

interface HumanModel {
  id: string;
  name: string;
  gender: string;
  garmentType: string;
  imageUrl: string;
}

interface GeneratedImage {
  id: string;
  status: string;
  resultImageUrl: string | null;
  processingTimeMs: number | null;
  createdAt: string;
  error: string | null;
}

export default function VirtualTryOn() {
  const { toast } = useToast();
  const [selectedModelId, setSelectedModelId] = useState<string>("");
  const [garmentImageUrl, setGarmentImageUrl] = useState("");
  const [garmentType, setGarmentType] = useState<string>("upper");

  const { data: modelsData } = useQuery<{ success: boolean; data: HumanModel[] }>({
    queryKey: ["/api/human-models", "active"],
    queryFn: async () => {
      const res = await fetch("/api/human-models?active=true");
      return res.json();
    },
  });

  const { data: historyData } = useQuery<{ success: boolean; data: GeneratedImage[] }>({
    queryKey: ["/api/ai/generated", "virtual-tryon"],
    queryFn: async () => {
      const res = await fetch("/api/ai/generated?type=virtual-tryon&limit=20");
      return res.json();
    },
  });

  const models = modelsData?.data || [];
  const history = historyData?.data || [];
  const selectedModel = models.find((m) => m.id === selectedModelId);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("/api/ai/virtual-tryon", "POST", {
        humanModelId: selectedModelId,
        garmentImageUrl,
        garmentType,
      });
      if (!res.ok) throw new Error((await res.json()).error);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ai/generated"] });
      toast({ title: "Try-on generated successfully" });
    },
    onError: (err: any) => {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-6">
      <Header title="Virtual Try-On" subtitle="AI-powered garment try-on using fal.ai Leffa" />

      <div className="mt-6 grid grid-cols-12 gap-6">
        {/* Controls */}
        <div className="col-span-12 lg:col-span-5">
          <Card>
            <CardHeader><CardTitle className="text-sm">Configuration</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Garment Image URL</Label>
                <Input
                  value={garmentImageUrl}
                  onChange={(e) => setGarmentImageUrl(e.target.value)}
                  placeholder="https://...product-image.jpg"
                />
                {garmentImageUrl && (
                  <img src={garmentImageUrl} alt="Garment" className="h-32 mt-2 rounded object-contain bg-gray-50 p-2" />
                )}
              </div>

              <div>
                <Label>Garment Type</Label>
                <Select value={garmentType} onValueChange={setGarmentType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="upper">Upper Body</SelectItem>
                    <SelectItem value="lower">Lower Body</SelectItem>
                    <SelectItem value="full">Full Body</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>Human Model</Label>
                <div className="grid grid-cols-3 gap-2 mt-2 max-h-64 overflow-y-auto">
                  {models.map((model) => (
                    <div
                      key={model.id}
                      onClick={() => setSelectedModelId(model.id)}
                      className={`cursor-pointer rounded-lg overflow-hidden border-2 transition ${
                        selectedModelId === model.id ? "border-[#1E3A5F] shadow-md" : "border-transparent hover:border-gray-300"
                      }`}
                    >
                      <img src={model.imageUrl} alt={model.name} className="w-full aspect-[3/4] object-cover" />
                      <p className="text-xs text-center py-1 truncate px-1">{model.name}</p>
                    </div>
                  ))}
                  {models.length === 0 && (
                    <p className="col-span-3 text-sm text-gray-500 text-center py-4">
                      No models uploaded. Go to Human Models to upload.
                    </p>
                  )}
                </div>
              </div>

              <Button
                className="w-full"
                onClick={() => generateMutation.mutate()}
                disabled={!selectedModelId || !garmentImageUrl || generateMutation.isPending}
              >
                {generateMutation.isPending ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Generating...</>
                ) : (
                  <><Shirt className="w-4 h-4 mr-2" />Generate Try-On</>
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
                <p className="text-gray-600">Generating virtual try-on...</p>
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
                  alt="Try-on result"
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
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {history.map((img) => (
                    <div key={img.id} className="rounded-lg overflow-hidden border">
                      {img.resultImageUrl ? (
                        <img src={img.resultImageUrl} alt="Result" className="w-full aspect-square object-cover" />
                      ) : (
                        <div className="w-full aspect-square bg-gray-100 flex items-center justify-center">
                          {img.status === "processing" ? (
                            <Loader2 className="w-6 h-6 text-gray-400 animate-spin" />
                          ) : img.status === "failed" ? (
                            <XCircle className="w-6 h-6 text-red-400" />
                          ) : (
                            <ImageIcon className="w-6 h-6 text-gray-400" />
                          )}
                        </div>
                      )}
                      <div className="p-2">
                        <Badge variant={img.status === "completed" ? "default" : img.status === "failed" ? "destructive" : "secondary"} className="text-xs">
                          {img.status}
                        </Badge>
                        {img.processingTimeMs && (
                          <span className="text-xs text-gray-400 ml-2">{(img.processingTimeMs / 1000).toFixed(1)}s</span>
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
