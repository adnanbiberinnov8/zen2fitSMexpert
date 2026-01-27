import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { 
  Upload, 
  FolderPlus, 
  Search, 
  Folder,
  ChevronRight,
  Image as ImageIcon,
  Check,
  Loader2,
  X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import type { LibraryImage, ImageFolder } from "@shared/email-builder-schema";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface ImagePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (image: { url: string; alt?: string; width?: number; height?: number }) => void;
  currentImageUrl?: string;
}

export default function ImagePicker({ open, onOpenChange, onSelect, currentImageUrl }: ImagePickerProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [activeTab, setActiveTab] = useState<"library" | "upload">("library");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedImage, setSelectedImage] = useState<LibraryImage | null>(null);
  const [folderPath, setFolderPath] = useState<ImageFolder[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadAlt, setUploadAlt] = useState("");

  const { data: foldersData = [] } = useQuery<ImageFolder[]>({
    queryKey: ["/api/image-library/folders"],
    enabled: open
  });

  const { data: imagesData, isLoading: imagesLoading } = useQuery<{ images: LibraryImage[]; total: number }>({
    queryKey: ["/api/image-library/images", { folderId: currentFolderId, search: searchQuery }],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (currentFolderId !== null) {
        params.set("folderId", currentFolderId);
      } else {
        params.set("folderId", "null");
      }
      if (searchQuery) {
        params.set("search", searchQuery);
      }
      const res = await fetch(`/api/image-library/images?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch images");
      return res.json();
    },
    enabled: open
  });

  const images = imagesData?.images || [];
  const currentFolderFolders = foldersData.filter(f => f.parentId === currentFolderId);

  useEffect(() => {
    if (open && currentImageUrl) {
      const matchingImage = images.find(img => img.cdnUrl === currentImageUrl);
      if (matchingImage) {
        setSelectedImage(matchingImage);
      }
    }
  }, [open, currentImageUrl, images]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadFile(file);
    setUploadAlt("");

    const reader = new FileReader();
    reader.onload = (e) => {
      setUploadPreview(e.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!uploadFile) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("image", uploadFile);
      formData.append("altText", uploadAlt);
      if (currentFolderId) {
        formData.append("folderId", currentFolderId);
      }

      const res = await fetch("/api/image-library/upload", {
        method: "POST",
        body: formData
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Upload failed");
      }

      const image = await res.json() as LibraryImage;
      
      queryClient.invalidateQueries({ queryKey: ["/api/image-library/images"] });
      
      onSelect({ 
        url: image.cdnUrl, 
        alt: image.altText,
        width: image.width,
        height: image.height
      });
      
      toast({ title: "Image uploaded and selected" });
      onOpenChange(false);
      resetUploadState();
    } catch (error: any) {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const resetUploadState = () => {
    setUploadFile(null);
    setUploadPreview(null);
    setUploadAlt("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const navigateToFolder = (folder: ImageFolder) => {
    setFolderPath([...folderPath, folder]);
    setCurrentFolderId(folder.id);
    setSearchQuery("");
  };

  const navigateToRoot = () => {
    setFolderPath([]);
    setCurrentFolderId(null);
    setSearchQuery("");
  };

  const handleSelectFromLibrary = () => {
    if (!selectedImage) return;
    
    onSelect({ 
      url: selectedImage.cdnUrl, 
      alt: selectedImage.altText,
      width: selectedImage.width,
      height: selectedImage.height
    });
    onOpenChange(false);
  };

  const handleClose = () => {
    onOpenChange(false);
    setSelectedImage(null);
    resetUploadState();
    setActiveTab("library");
    navigateToRoot();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Select Image</DialogTitle>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "library" | "upload")} className="flex-1 flex flex-col min-h-0">
          <TabsList className="shrink-0">
            <TabsTrigger value="library">Choose from Library</TabsTrigger>
            <TabsTrigger value="upload">Upload New</TabsTrigger>
          </TabsList>

          <TabsContent value="library" className="flex-1 flex flex-col min-h-0 mt-4">
            <div className="flex items-center gap-4 mb-4">
              <div className="flex items-center gap-1 text-sm text-gray-500">
                <span className="cursor-pointer hover:text-blue-600" onClick={navigateToRoot}>Root</span>
                {folderPath.map((folder, idx) => (
                  <span key={folder.id} className="flex items-center gap-1">
                    <ChevronRight className="h-4 w-4" />
                    <span 
                      className="cursor-pointer hover:text-blue-600"
                      onClick={() => {
                        const newPath = folderPath.slice(0, idx + 1);
                        setFolderPath(newPath);
                        setCurrentFolderId(folder.id);
                      }}
                    >
                      {folder.name}
                    </span>
                  </span>
                ))}
              </div>
              <div className="flex-1" />
              <div className="relative w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Search images..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto border rounded-lg p-4 bg-gray-50">
              {imagesLoading ? (
                <div className="flex items-center justify-center h-48">
                  <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
                </div>
              ) : (
                <>
                  {currentFolderFolders.length > 0 && (
                    <div className="mb-4">
                      <div className="grid grid-cols-4 gap-3">
                        {currentFolderFolders.map(folder => (
                          <div
                            key={folder.id}
                            className="flex flex-col items-center p-3 rounded-lg border bg-white hover:bg-gray-50 cursor-pointer"
                            onClick={() => navigateToFolder(folder)}
                          >
                            <Folder className="h-8 w-8 text-blue-500 mb-1" />
                            <span className="text-xs font-medium text-center truncate w-full">{folder.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {images.length === 0 && currentFolderFolders.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400">
                      <ImageIcon className="h-12 w-12 mb-2" />
                      <p className="text-sm">No images found</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-3">
                      {images.map(image => (
                        <div
                          key={image.id}
                          className={`relative rounded-lg border bg-white overflow-hidden cursor-pointer transition-all ${
                            selectedImage?.id === image.id ? "ring-2 ring-blue-500" : "hover:ring-2 hover:ring-gray-300"
                          }`}
                          onClick={() => setSelectedImage(image)}
                        >
                          <div className="aspect-square bg-gray-100 flex items-center justify-center">
                            <img
                              src={image.cdnUrl}
                              alt={image.altText || image.fileName}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          </div>
                          <div className="p-2">
                            <p className="text-xs truncate">{image.originalFileName}</p>
                            <p className="text-xs text-gray-400">{formatFileSize(image.fileSize)}</p>
                          </div>
                          {selectedImage?.id === image.id && (
                            <div className="absolute top-2 right-2 bg-blue-500 text-white rounded-full p-1">
                              <Check className="h-3 w-3" />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {selectedImage && (
              <div className="mt-4 p-3 border rounded-lg bg-blue-50 flex items-center gap-3">
                <img src={selectedImage.cdnUrl} alt="" className="w-12 h-12 object-cover rounded" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{selectedImage.originalFileName}</p>
                  <p className="text-xs text-gray-500">
                    {selectedImage.width && selectedImage.height ? `${selectedImage.width}×${selectedImage.height}px • ` : ""}
                    {formatFileSize(selectedImage.fileSize)}
                  </p>
                </div>
                <Button onClick={handleSelectFromLibrary}>
                  Select Image
                </Button>
              </div>
            )}
          </TabsContent>

          <TabsContent value="upload" className="flex-1 flex flex-col min-h-0 mt-4">
            {!uploadPreview ? (
              <div 
                className="flex-1 border-2 border-dashed rounded-lg flex flex-col items-center justify-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-12 w-12 text-gray-400 mb-4" />
                <p className="text-lg font-medium text-gray-600">Click to upload or drag and drop</p>
                <p className="text-sm text-gray-400 mt-1">PNG, JPG, WEBP, GIF up to 5MB</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </div>
            ) : (
              <div className="flex-1 flex gap-6">
                <div className="flex-1 flex items-center justify-center bg-gray-100 rounded-lg overflow-hidden">
                  <img 
                    src={uploadPreview} 
                    alt="Preview" 
                    className="max-w-full max-h-[300px] object-contain"
                  />
                </div>
                <div className="w-64 space-y-4">
                  <div>
                    <Label className="text-sm font-medium">File</Label>
                    <p className="text-sm text-gray-600 truncate">{uploadFile?.name}</p>
                    <p className="text-xs text-gray-400">{uploadFile && formatFileSize(uploadFile.size)}</p>
                  </div>
                  <div>
                    <Label htmlFor="altText">Alt Text</Label>
                    <Input
                      id="altText"
                      value={uploadAlt}
                      onChange={e => setUploadAlt(e.target.value)}
                      placeholder="Describe the image"
                      className="mt-1"
                    />
                  </div>
                  <div className="pt-4 space-y-2">
                    <Button 
                      className="w-full" 
                      onClick={handleUpload}
                      disabled={uploading}
                    >
                      {uploading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Upload className="h-4 w-4 mr-2" />}
                      Upload & Select
                    </Button>
                    <Button 
                      variant="outline" 
                      className="w-full"
                      onClick={resetUploadState}
                    >
                      Choose Different File
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
