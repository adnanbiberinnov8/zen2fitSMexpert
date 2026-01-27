import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { 
  Upload, 
  FolderPlus, 
  Search, 
  MoreVertical, 
  Trash2, 
  Edit, 
  Move, 
  Image as ImageIcon,
  Folder,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Info,
  X,
  Check,
  Loader2,
  AlertTriangle,
  CheckCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { LibraryImage, ImageFolder } from "@shared/email-builder-schema";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ImageLibrary() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedImage, setSelectedImage] = useState<LibraryImage | null>(null);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [editImageOpen, setEditImageOpen] = useState(false);
  const [editingImage, setEditingImage] = useState<LibraryImage | null>(null);
  const [editFileName, setEditFileName] = useState("");
  const [editAltText, setEditAltText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [folderPath, setFolderPath] = useState<ImageFolder[]>([]);

  const { data: storageConfig } = useQuery<{ provider: string; hasPublicCdn: boolean; warning: string | null }>({
    queryKey: ["/api/image-library/storage-config"]
  });

  const { data: foldersData = [], isLoading: foldersLoading } = useQuery<ImageFolder[]>({
    queryKey: ["/api/image-library/folders"]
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
    }
  });

  const images = imagesData?.images || [];
  const currentFolderFolders = foldersData.filter(f => f.parentId === currentFolderId);

  const createFolderMutation = useMutation({
    mutationFn: async (name: string) => {
      return apiRequest("/api/image-library/folders", "POST", { name, parentId: currentFolderId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/image-library/folders"] });
      setCreateFolderOpen(false);
      setNewFolderName("");
      toast({ title: "Folder created" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to create folder", description: error.message, variant: "destructive" });
    }
  });

  const deleteFolderMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(`/api/image-library/folders/${id}`, "DELETE");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/image-library/folders"] });
      toast({ title: "Folder deleted" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to delete folder", description: error.message, variant: "destructive" });
    }
  });

  const updateImageMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: { fileName?: string; altText?: string; folderId?: string | null } }) => {
      return apiRequest(`/api/image-library/images/${id}`, "PATCH", updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/image-library/images"] });
      setEditImageOpen(false);
      setEditingImage(null);
      toast({ title: "Image updated" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to update image", description: error.message, variant: "destructive" });
    }
  });

  const deleteImageMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(`/api/image-library/images/${id}`, "DELETE");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/image-library/images"] });
      setSelectedImage(null);
      toast({ title: "Image deleted" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to delete image", description: error.message, variant: "destructive" });
    }
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const formData = new FormData();
        formData.append("image", file);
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
      }

      queryClient.invalidateQueries({ queryKey: ["/api/image-library/images"] });
      toast({ title: `${files.length} image(s) uploaded` });
    } catch (error: any) {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const navigateToFolder = (folder: ImageFolder) => {
    setFolderPath([...folderPath, folder]);
    setCurrentFolderId(folder.id);
    setSearchQuery("");
  };

  const navigateUp = () => {
    if (folderPath.length === 0) return;
    const newPath = folderPath.slice(0, -1);
    setFolderPath(newPath);
    setCurrentFolderId(newPath.length > 0 ? newPath[newPath.length - 1].id : null);
  };

  const navigateToRoot = () => {
    setFolderPath([]);
    setCurrentFolderId(null);
    setSearchQuery("");
  };

  const openEditDialog = (image: LibraryImage) => {
    setEditingImage(image);
    setEditFileName(image.fileName);
    setEditAltText(image.altText || "");
    setEditImageOpen(true);
  };

  return (
    <div className="flex h-screen bg-gray-50">
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="bg-white border-b px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href="/email-builder">
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="h-4 w-4 mr-2" /> Back to Email Builder
                </Button>
              </Link>
              <div>
                <h1 className="text-2xl font-bold text-[#1E3A5F]">Image Library</h1>
                <p className="text-gray-500 text-sm">Manage images for email templates</p>
              </div>
              {storageConfig && (
                <div className={`ml-4 px-3 py-1.5 rounded-lg text-xs flex items-center gap-2 ${
                  storageConfig.hasPublicCdn 
                    ? "bg-green-50 text-green-700 border border-green-200" 
                    : "bg-amber-50 text-amber-700 border border-amber-200"
                }`}>
                  {storageConfig.hasPublicCdn ? (
                    <><CheckCircle className="h-3.5 w-3.5" /> External CDN configured</>
                  ) : (
                    <><AlertTriangle className="h-3.5 w-3.5" /> Using API proxy (configure S3/CDN for production)</>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button 
                variant="outline" 
                onClick={() => setCreateFolderOpen(true)}
              >
                <FolderPlus className="h-4 w-4 mr-2" /> New Folder
              </Button>
              <Button onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                {uploading ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4 mr-2" />
                )}
                Upload Images
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleUpload}
                className="hidden"
              />
            </div>
          </div>
        </div>

        <div className="flex-1 flex overflow-hidden">
          <div className="w-64 bg-white border-r p-4 overflow-y-auto">
            <h3 className="text-sm font-semibold text-gray-500 uppercase mb-3">Folders</h3>
            <div 
              className={`flex items-center gap-2 p-2 rounded cursor-pointer ${currentFolderId === null && !searchQuery ? "bg-blue-50 text-blue-700" : "hover:bg-gray-100"}`}
              onClick={navigateToRoot}
            >
              <Folder className="h-4 w-4" />
              <span className="text-sm">All Images</span>
            </div>
            {foldersData.filter(f => f.parentId === null).map(folder => (
              <div key={folder.id} className="mt-1">
                <div 
                  className={`flex items-center gap-2 p-2 rounded cursor-pointer group ${currentFolderId === folder.id ? "bg-blue-50 text-blue-700" : "hover:bg-gray-100"}`}
                  onClick={() => { setFolderPath([folder]); setCurrentFolderId(folder.id); }}
                >
                  <Folder className="h-4 w-4" />
                  <span className="text-sm flex-1 truncate">{folder.name}</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild onClick={e => e.stopPropagation()}>
                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100">
                        <MoreVertical className="h-3 w-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onClick={() => deleteFolderMutation.mutate(folder.id)}>
                        <Trash2 className="h-4 w-4 mr-2" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </div>

          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="bg-white border-b px-4 py-3 flex items-center gap-4">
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

            <div className="flex-1 overflow-y-auto p-4">
              {imagesLoading || foldersLoading ? (
                <div className="flex items-center justify-center h-64">
                  <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
                </div>
              ) : (
                <>
                  {currentFolderFolders.length > 0 && (
                    <div className="mb-6">
                      <h3 className="text-sm font-medium text-gray-500 mb-3">Folders</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                        {currentFolderFolders.map(folder => (
                          <div
                            key={folder.id}
                            className="flex flex-col items-center p-4 rounded-lg border bg-white hover:bg-gray-50 cursor-pointer group"
                            onClick={() => navigateToFolder(folder)}
                          >
                            <Folder className="h-12 w-12 text-blue-500 mb-2" />
                            <span className="text-sm font-medium text-center truncate w-full">{folder.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {images.length === 0 && currentFolderFolders.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-64 text-gray-400">
                      <ImageIcon className="h-16 w-16 mb-4" />
                      <p className="text-lg font-medium">No images yet</p>
                      <p className="text-sm">Upload images to get started</p>
                    </div>
                  ) : (
                    <div>
                      <h3 className="text-sm font-medium text-gray-500 mb-3">Images ({images.length})</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                        {images.map(image => (
                          <div
                            key={image.id}
                            className={`relative rounded-lg border bg-white overflow-hidden group cursor-pointer ${selectedImage?.id === image.id ? "ring-2 ring-blue-500" : ""}`}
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
                              <p className="text-xs font-medium truncate">{image.originalFileName}</p>
                              <p className="text-xs text-gray-400">{formatFileSize(image.fileSize)}</p>
                            </div>
                            <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild onClick={e => e.stopPropagation()}>
                                  <Button variant="secondary" size="sm" className="h-7 w-7 p-0">
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent>
                                  <DropdownMenuItem onClick={() => openEditDialog(image)}>
                                    <Edit className="h-4 w-4 mr-2" /> Edit Details
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem 
                                    onClick={() => deleteImageMutation.mutate(image.id)}
                                    className="text-red-600"
                                  >
                                    <Trash2 className="h-4 w-4 mr-2" /> Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {selectedImage && (
            <div className="w-80 bg-white border-l p-4 overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold">Image Details</h3>
                <Button variant="ghost" size="sm" onClick={() => setSelectedImage(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden mb-4">
                <img
                  src={selectedImage.cdnUrl}
                  alt={selectedImage.altText || selectedImage.fileName}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-3 text-sm">
                <div>
                  <label className="text-gray-500">File Name</label>
                  <p className="font-medium truncate">{selectedImage.originalFileName}</p>
                </div>
                <div>
                  <label className="text-gray-500">Size</label>
                  <p className="font-medium">{formatFileSize(selectedImage.fileSize)}</p>
                </div>
                {selectedImage.width && selectedImage.height && (
                  <div>
                    <label className="text-gray-500">Dimensions</label>
                    <p className="font-medium">{selectedImage.width} × {selectedImage.height}px</p>
                  </div>
                )}
                <div>
                  <label className="text-gray-500">Alt Text</label>
                  <p className="font-medium">{selectedImage.altText || "(none)"}</p>
                </div>
                <div>
                  <label className="text-gray-500">URL</label>
                  <Input
                    value={selectedImage.cdnUrl}
                    readOnly
                    className="text-xs mt-1"
                    onClick={e => (e.target as HTMLInputElement).select()}
                  />
                </div>
                <div className="pt-2 flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => openEditDialog(selectedImage)}>
                    <Edit className="h-4 w-4 mr-1" /> Edit
                  </Button>
                  <Button size="sm" variant="outline" className="flex-1 text-red-600" onClick={() => deleteImageMutation.mutate(selectedImage.id)}>
                    <Trash2 className="h-4 w-4 mr-1" /> Delete
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={createFolderOpen} onOpenChange={setCreateFolderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Folder</DialogTitle>
            <DialogDescription>Create a new folder to organize your images</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label htmlFor="folderName">Folder Name</Label>
            <Input
              id="folderName"
              value={newFolderName}
              onChange={e => setNewFolderName(e.target.value)}
              placeholder="Enter folder name"
              className="mt-2"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateFolderOpen(false)}>Cancel</Button>
            <Button 
              onClick={() => createFolderMutation.mutate(newFolderName)}
              disabled={!newFolderName.trim() || createFolderMutation.isPending}
            >
              {createFolderMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editImageOpen} onOpenChange={setEditImageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Image</DialogTitle>
            <DialogDescription>Update image details</DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div>
              <Label htmlFor="editFileName">File Name</Label>
              <Input
                id="editFileName"
                value={editFileName}
                onChange={e => setEditFileName(e.target.value)}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="editAltText">Alt Text</Label>
              <Textarea
                id="editAltText"
                value={editAltText}
                onChange={e => setEditAltText(e.target.value)}
                placeholder="Describe the image for accessibility"
                className="mt-2"
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditImageOpen(false)}>Cancel</Button>
            <Button 
              onClick={() => editingImage && updateImageMutation.mutate({ 
                id: editingImage.id, 
                updates: { fileName: editFileName, altText: editAltText } 
              })}
              disabled={updateImageMutation.isPending}
            >
              {updateImageMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
