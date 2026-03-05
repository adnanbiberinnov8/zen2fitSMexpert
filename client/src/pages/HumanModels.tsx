import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import Header from "@/components/Header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Upload, UserCircle, Trash2, Plus } from "lucide-react";

interface HumanModel {
  id: string;
  name: string;
  gender: string;
  garmentType: string;
  imageUrl: string;
  isActive: boolean;
  tags: string[];
  createdAt: string;
}

export default function HumanModels() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [genderFilter, setGenderFilter] = useState<string>("all");
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadForm, setUploadForm] = useState({ name: "", gender: "female", garmentType: "upper" });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const { data, isLoading } = useQuery<{ success: boolean; data: HumanModel[] }>({
    queryKey: ["/api/human-models", genderFilter],
    queryFn: async () => {
      const params = genderFilter !== "all" ? `?gender=${genderFilter}&active=true` : "?active=true";
      const res = await fetch(`/api/human-models${params}`);
      return res.json();
    },
  });

  const models = data?.data || [];

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error("No file selected");
      const formData = new FormData();
      formData.append("image", selectedFile);
      formData.append("name", uploadForm.name || selectedFile.name);
      formData.append("gender", uploadForm.gender);
      formData.append("garmentType", uploadForm.garmentType);
      const res = await fetch("/api/human-models/upload", { method: "POST", body: formData });
      if (!res.ok) throw new Error((await res.json()).error);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/human-models"] });
      setIsUploadOpen(false);
      setSelectedFile(null);
      setUploadForm({ name: "", gender: "female", garmentType: "upper" });
      toast({ title: "Model uploaded" });
    },
    onError: (err: any) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/human-models/${id}`, { method: "DELETE" });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/human-models"] });
      toast({ title: "Model removed" });
    },
  });

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <Header title="Human Models" subtitle="Model images for virtual try-on" />
        <div className="flex gap-3">
          <Select value={genderFilter} onValueChange={setGenderFilter}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="female">Female</SelectItem>
              <SelectItem value="male">Male</SelectItem>
              <SelectItem value="unisex">Unisex</SelectItem>
            </SelectContent>
          </Select>

          <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="w-4 h-4 mr-2" />Upload Model</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Upload Human Model</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div
                  className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-[#1E3A5F] transition"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {selectedFile ? (
                    <div>
                      <img
                        src={URL.createObjectURL(selectedFile)}
                        alt="Preview"
                        className="h-32 mx-auto rounded-lg object-cover mb-2"
                      />
                      <p className="text-sm text-gray-600">{selectedFile.name}</p>
                    </div>
                  ) : (
                    <>
                      <Upload className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                      <p className="text-sm text-gray-600">Click to select image</p>
                    </>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                </div>
                <div>
                  <Label>Name</Label>
                  <Input
                    value={uploadForm.name}
                    onChange={(e) => setUploadForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Model name"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Gender</Label>
                    <Select value={uploadForm.gender} onValueChange={(v) => setUploadForm((p) => ({ ...p, gender: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="female">Female</SelectItem>
                        <SelectItem value="male">Male</SelectItem>
                        <SelectItem value="unisex">Unisex</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Garment Type</Label>
                    <Select value={uploadForm.garmentType} onValueChange={(v) => setUploadForm((p) => ({ ...p, garmentType: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="upper">Upper Body</SelectItem>
                        <SelectItem value="lower">Lower Body</SelectItem>
                        <SelectItem value="full">Full Body</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button
                  className="w-full"
                  onClick={() => uploadMutation.mutate()}
                  disabled={!selectedFile || uploadMutation.isPending}
                >
                  {uploadMutation.isPending ? "Uploading..." : "Upload"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {isLoading ? (
        <p className="text-gray-500">Loading...</p>
      ) : models.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <UserCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-600">No models uploaded yet</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {models.map((model) => (
            <Card key={model.id} className="overflow-hidden group">
              <div className="aspect-[3/4] relative">
                <img
                  src={model.imageUrl}
                  alt={model.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition flex items-end justify-center opacity-0 group-hover:opacity-100">
                  <Button
                    variant="destructive"
                    size="sm"
                    className="mb-3"
                    onClick={() => deleteMutation.mutate(model.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" />
                    Remove
                  </Button>
                </div>
              </div>
              <CardContent className="p-3">
                <p className="font-medium text-sm truncate">{model.name}</p>
                <div className="flex gap-1.5 mt-1.5">
                  <Badge variant="outline" className="text-xs capitalize">{model.gender}</Badge>
                  <Badge variant="secondary" className="text-xs capitalize">{model.garmentType}</Badge>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
