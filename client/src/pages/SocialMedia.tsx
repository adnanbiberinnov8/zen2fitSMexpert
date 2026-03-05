import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Instagram,
  Music2,
  Facebook,
  Linkedin,
  Copy,
  Download,
  Trash2,
  Video,
  Image,
  Layout,
  Play,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

const PLATFORM_ICONS: Record<string, React.ReactNode> = {
  instagram: <Instagram className="h-4 w-4" />,
  tiktok: <Music2 className="h-4 w-4" />,
  facebook: <Facebook className="h-4 w-4" />,
  linkedin: <Linkedin className="h-4 w-4" />,
};

const PLATFORM_COLORS: Record<string, string> = {
  instagram: "bg-gradient-to-br from-purple-500 to-pink-500",
  tiktok: "bg-black",
  facebook: "bg-blue-600",
  linkedin: "bg-blue-700",
};

const CONTENT_TYPE_ICONS: Record<string, React.ReactNode> = {
  post: <Image className="h-3 w-3" />,
  story: <Layout className="h-3 w-3" />,
  reel: <Play className="h-3 w-3" />,
  carousel: <Layout className="h-3 w-3" />,
  video: <Video className="h-3 w-3" />,
};

const PLATFORMS = ["all", "instagram", "tiktok", "facebook", "linkedin"] as const;
const CONTENT_TYPES = ["all", "post", "story", "reel", "carousel", "video"] as const;

interface SocialPost {
  id: string;
  platform: string;
  contentType: string;
  caption: string | null;
  hashtags: string[];
  imageIds: string[];
  videoId: string | null;
  dimensions: { width: number; height: number } | null;
  status: string;
  metadata: any;
  createdAt: string;
  images: Array<{ id: string; resultImageUrl: string | null; status: string }>;
  video: { id: string; resultImageUrl: string | null; status: string } | null;
}

export default function SocialMedia() {
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [selectedPost, setSelectedPost] = useState<SocialPost | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<{ posts: SocialPost[] }>({
    queryKey: ["/api/social-media/posts", platformFilter, typeFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (platformFilter !== "all") params.set("platform", platformFilter);
      if (typeFilter !== "all") params.set("contentType", typeFilter);
      const res = await fetch(`/api/social-media/posts?${params}`);
      return res.json();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/social-media/posts/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/social-media/posts"] });
      setSelectedPost(null);
      toast({ title: "Post deleted" });
    },
  });

  const posts = data?.posts || [];

  const copyCaption = (caption: string) => {
    navigator.clipboard.writeText(caption);
    toast({ title: "Caption copied to clipboard" });
  };

  const getImageUrl = (post: SocialPost): string | null => {
    if (post.images?.length > 0 && post.images[0].resultImageUrl) {
      return post.images[0].resultImageUrl;
    }
    if (post.video?.resultImageUrl) {
      return post.video.resultImageUrl;
    }
    return null;
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-[#1E3A5F]">Social Media</h1>
        <p className="text-sm text-gray-500 mt-1">
          AI-generated content for Instagram, TikTok, Facebook & LinkedIn. Use the AI Assistant to create posts.
        </p>
      </div>

      {/* Platform tabs */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {PLATFORMS.map((p) => (
          <Button
            key={p}
            variant={platformFilter === p ? "default" : "outline"}
            size="sm"
            className={platformFilter === p ? "bg-[#1E3A5F]" : ""}
            onClick={() => setPlatformFilter(p)}
          >
            {p !== "all" && <span className="mr-1.5">{PLATFORM_ICONS[p]}</span>}
            {p.charAt(0).toUpperCase() + p.slice(1)}
          </Button>
        ))}
      </div>

      {/* Content type filter */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {CONTENT_TYPES.map((t) => (
          <Button
            key={t}
            variant={typeFilter === t ? "default" : "ghost"}
            size="sm"
            className={typeFilter === t ? "bg-[#2A4A70]" : ""}
            onClick={() => setTypeFilter(t)}
          >
            {t !== "all" && <span className="mr-1">{CONTENT_TYPE_ICONS[t]}</span>}
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </Button>
        ))}
      </div>

      {/* Content grid */}
      {isLoading ? (
        <div className="text-center py-20 text-gray-400">Loading posts...</div>
      ) : posts.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
            <Image className="h-8 w-8 text-gray-400" />
          </div>
          <h3 className="font-medium text-gray-700 mb-1">No posts yet</h3>
          <p className="text-sm text-gray-500">
            Open the AI Assistant and ask: "Create an Instagram post about spring fitness collection"
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {posts.map((post) => {
            const imageUrl = getImageUrl(post);
            const hashtags = Array.isArray(post.hashtags) ? post.hashtags : [];

            return (
              <div
                key={post.id}
                className="bg-white rounded-xl border border-gray-200 overflow-hidden hover:shadow-md transition-shadow cursor-pointer group"
                onClick={() => setSelectedPost(post)}
              >
                {/* Thumbnail */}
                <div className="relative aspect-square bg-gray-100">
                  {imageUrl ? (
                    post.contentType === "video" ? (
                      <video
                        src={imageUrl}
                        className="w-full h-full object-cover"
                        muted
                      />
                    ) : (
                      <img
                        src={imageUrl}
                        alt={post.caption || ""}
                        className="w-full h-full object-cover"
                      />
                    )
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-300">
                      {post.contentType === "video" ? (
                        <Video className="h-12 w-12" />
                      ) : (
                        <Image className="h-12 w-12" />
                      )}
                    </div>
                  )}

                  {/* Platform badge */}
                  <div
                    className={`absolute top-2 left-2 ${PLATFORM_COLORS[post.platform] || "bg-gray-600"} text-white rounded-full p-1.5`}
                  >
                    {PLATFORM_ICONS[post.platform]}
                  </div>

                  {/* Content type badge */}
                  <Badge className="absolute top-2 right-2 bg-white/90 text-gray-700 text-[10px]">
                    {post.contentType}
                  </Badge>

                  {/* Carousel indicator */}
                  {post.contentType === "carousel" && post.imageIds.length > 1 && (
                    <Badge className="absolute bottom-2 right-2 bg-black/60 text-white text-[10px]">
                      1/{post.imageIds.length}
                    </Badge>
                  )}
                </div>

                {/* Info */}
                <div className="p-3">
                  <p className="text-sm text-gray-800 line-clamp-2 mb-2">
                    {post.caption || "No caption"}
                  </p>
                  {hashtags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {hashtags.slice(0, 4).map((tag, i) => (
                        <span key={i} className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                          {tag}
                        </span>
                      ))}
                      {hashtags.length > 4 && (
                        <span className="text-[10px] text-gray-400">+{hashtags.length - 4}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail dialog */}
      <Dialog open={!!selectedPost} onOpenChange={() => setSelectedPost(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selectedPost && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span className={`${PLATFORM_COLORS[selectedPost.platform]} text-white rounded-full p-1.5`}>
                    {PLATFORM_ICONS[selectedPost.platform]}
                  </span>
                  {selectedPost.platform.charAt(0).toUpperCase() + selectedPost.platform.slice(1)} {selectedPost.contentType}
                </DialogTitle>
              </DialogHeader>

              {/* Image/Video */}
              {(() => {
                const url = getImageUrl(selectedPost);
                if (!url) return null;
                if (selectedPost.contentType === "video") {
                  return (
                    <video src={url} controls className="w-full rounded-lg" />
                  );
                }
                return <img src={url} alt="" className="w-full rounded-lg" />;
              })()}

              {/* Carousel images */}
              {selectedPost.contentType === "carousel" && selectedPost.images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {selectedPost.images.map((img, i) => (
                    img.resultImageUrl && (
                      <img
                        key={i}
                        src={img.resultImageUrl}
                        alt={`Slide ${i + 1}`}
                        className="h-32 rounded-lg flex-shrink-0"
                      />
                    )
                  ))}
                </div>
              )}

              {/* Caption */}
              {selectedPost.caption && (
                <div className="bg-gray-50 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-gray-500 uppercase">Caption</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => copyCaption(selectedPost.caption || "")}
                    >
                      <Copy className="h-3 w-3 mr-1" /> Copy
                    </Button>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{selectedPost.caption}</p>
                </div>
              )}

              {/* Hashtags */}
              {Array.isArray(selectedPost.hashtags) && selectedPost.hashtags.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-gray-500 uppercase">Hashtags</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => copyCaption((selectedPost.hashtags as string[]).join(" "))}
                    >
                      <Copy className="h-3 w-3 mr-1" /> Copy
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(selectedPost.hashtags as string[]).map((tag, i) => (
                      <span key={i} className="text-xs text-blue-600 bg-blue-50 px-2 py-1 rounded">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Dimensions */}
              {selectedPost.dimensions && (
                <p className="text-xs text-gray-400">
                  Dimensions: {(selectedPost.dimensions as any).width}x{(selectedPost.dimensions as any).height}
                </p>
              )}

              {/* Actions */}
              <div className="flex gap-2 pt-2 border-t">
                {getImageUrl(selectedPost) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const url = getImageUrl(selectedPost);
                      if (url) window.open(url, "_blank");
                    }}
                  >
                    <Download className="h-4 w-4 mr-1" /> Download
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="text-red-600 border-red-200 hover:bg-red-50"
                  onClick={() => deleteMutation.mutate(selectedPost.id)}
                  disabled={deleteMutation.isPending}
                >
                  <Trash2 className="h-4 w-4 mr-1" /> Delete
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
