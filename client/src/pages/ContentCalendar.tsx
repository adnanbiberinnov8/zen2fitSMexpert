import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Image,
  Film,
  Circle,
  Layout,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  CalendarDays,
  Instagram,
  AlertTriangle,
  Trash2,
  ExternalLink,
  Mail,
  Users,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

const DAYS_OF_WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const STATUS_COLORS: Record<string, Record<string, string>> = {
  instagram: {
    scheduled: "bg-blue-500",
    publishing: "bg-yellow-500",
    published: "bg-green-500",
    failed: "bg-red-500",
    cancelled: "bg-gray-400",
  },
  email: {
    scheduled: "bg-purple-500",
    sending: "bg-indigo-500",
    completed: "bg-green-500",
    failed: "bg-red-500",
    draft: "bg-gray-400",
    paused: "bg-yellow-500",
  },
};

const TYPE_ICONS: Record<string, React.ReactNode> = {
  post: <Image className="h-3 w-3" />,
  reel: <Film className="h-3 w-3" />,
  story: <Circle className="h-3 w-3" />,
  carousel: <Layout className="h-3 w-3" />,
};

interface CalendarItem {
  id: string;
  type: 'instagram' | 'email';
  scheduledAt: number;
  status: string;
  // Instagram fields
  socialMediaPostId?: string;
  instagramConnectionId?: string;
  publishType?: string;
  instagramMediaId?: string | null;
  instagramPermalink?: string | null;
  error?: string | null;
  attemptCount?: number;
  post?: {
    id: string;
    caption: string | null;
    platform: string;
    contentType: string;
  } | null;
  thumbnail?: string | null;
  connection?: {
    username: string | null;
    profilePictureUrl: string | null;
  } | null;
  // Email fields
  name?: string;
  templateName?: string | null;
  segmentName?: string | null;
  segmentId?: string | null;
  manualEmailCount?: number;
  fromEmail?: string | null;
  fromName?: string | null;
  stats?: any;
  totalEmails?: number | null;
  sentCount?: number | null;
}

interface SocialPost {
  id: string;
  platform: string;
  contentType: string;
  caption: string | null;
  hashtags: string[];
  imageIds: string[];
  videoId: string | null;
  status: string;
  createdAt: string;
  images: Array<{ id: string; resultImageUrl: string | null }>;
  video: { id: string; resultImageUrl: string | null } | null;
}

interface InstagramConnection {
  id: string;
  instagramUsername: string | null;
  isActive: boolean;
}

interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  sendgridTemplateId: string | null;
  status: string;
}

interface Segment {
  id: string;
  name: string;
  userCount?: number;
}

function getCalendarDays(year: number, month: number) {
  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);
  const daysInMonth = lastDay.getDate();

  // Monday = 0, Sunday = 6
  let startDay = firstDay.getDay() - 1;
  if (startDay < 0) startDay = 6;

  const days: (number | null)[] = [];
  for (let i = 0; i < startDay; i++) days.push(null);
  for (let i = 1; i <= daysInMonth; i++) days.push(i);
  while (days.length % 7 !== 0) days.push(null);

  return days;
}

export default function ContentCalendar() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<CalendarItem | null>(null);
  const [dayDetailDay, setDayDetailDay] = useState<number | null>(null);
  const [addTab, setAddTab] = useState<'instagram' | 'email'>('instagram');

  // Instagram add flow state
  const [addTime, setAddTime] = useState("12:00");
  const [addConnectionId, setAddConnectionId] = useState("");
  const [addPostId, setAddPostId] = useState("");
  const [addPublishType, setAddPublishType] = useState("post");

  // Email add flow state
  const [emailTime, setEmailTime] = useState("12:00");
  const [emailTemplateId, setEmailTemplateId] = useState("");
  const [emailRecipientMode, setEmailRecipientMode] = useState<'segment' | 'manual'>('segment');
  const [emailSegmentId, setEmailSegmentId] = useState("");
  const [emailManualEmails, setEmailManualEmails] = useState("");
  const [emailFromEmail, setEmailFromEmail] = useState("");
  const [emailFromName, setEmailFromName] = useState("");

  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: calendarData, isLoading } = useQuery<{ year: number; month: number; days: Record<number, CalendarItem[]> }>({
    queryKey: ["/api/instagram/calendar", year, month],
    queryFn: async () => {
      const res = await fetch(`/api/instagram/calendar?year=${year}&month=${month}`);
      return res.json();
    },
  });

  const { data: postsData } = useQuery<{ posts: SocialPost[] }>({
    queryKey: ["/api/social-media/posts"],
    enabled: isAddDialogOpen && addTab === 'instagram',
  });

  const { data: connectionsData } = useQuery<{ connections: InstagramConnection[] }>({
    queryKey: ["/api/instagram/connections"],
  });

  const { data: templatesData } = useQuery<{ templates: EmailTemplate[] }>({
    queryKey: ["/api/email-builder/templates"],
    enabled: isAddDialogOpen,
    queryFn: async () => {
      const res = await fetch("/api/email-builder/templates");
      const data = await res.json();
      return { templates: Array.isArray(data) ? data : data.templates || [] };
    },
  });

  const { data: segmentsData } = useQuery<{ segments: Segment[] }>({
    queryKey: ["/api/segments"],
    enabled: isAddDialogOpen && addTab === 'email',
    queryFn: async () => {
      const res = await fetch("/api/segments");
      const data = await res.json();
      return { segments: data.data || data.segments || data };
    },
  });

  const scheduleMutation = useMutation({
    mutationFn: async () => {
      if (!addPostId || !addConnectionId || !selectedDay) throw new Error("Fill all fields");
      const scheduledAt = Math.floor(new Date(`${year}-${String(month).padStart(2, '0')}-${String(selectedDay).padStart(2, '0')}T${addTime}:00`).getTime() / 1000);
      const res = await apiRequest("/api/instagram/schedule", "POST", {
        socialMediaPostId: addPostId,
        instagramConnectionId: addConnectionId,
        scheduledAt,
        publishType: addPublishType,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/instagram/calendar"] });
      queryClient.invalidateQueries({ queryKey: ["/api/instagram/scheduled"] });
      setIsAddDialogOpen(false);
      setAddPostId("");
      toast({ title: "Post scheduled" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to schedule", description: error.message, variant: "destructive" });
    },
  });

  const scheduleEmailMutation = useMutation({
    mutationFn: async () => {
      if (!emailTemplateId || !selectedDay) throw new Error("Select a template");
      if (emailRecipientMode === 'segment' && !emailSegmentId) throw new Error("Select a segment");
      if (emailRecipientMode === 'manual' && !emailManualEmails.trim()) throw new Error("Enter at least one email");

      const template = templates.find(t => t.id === emailTemplateId);
      if (!template?.sendgridTemplateId) throw new Error("Template has no SendGrid ID. Sync the template first.");

      const sendAt = Math.floor(new Date(`${year}-${String(month).padStart(2, '0')}-${String(selectedDay).padStart(2, '0')}T${emailTime}:00`).getTime() / 1000);

      const manualEmails = emailRecipientMode === 'manual'
        ? emailManualEmails.split(/[,;\n]+/).map(e => e.trim()).filter(Boolean)
        : undefined;

      const res = await apiRequest("/api/campaigns", "POST", {
        name: `${template.name} - ${MONTH_NAMES[month - 1]} ${selectedDay}`,
        segment_id: emailRecipientMode === 'segment' ? emailSegmentId : undefined,
        sendgrid_template_id: template.sendgridTemplateId,
        from_email: emailFromEmail || undefined,
        from_name: emailFromName || undefined,
        send_at: sendAt,
        manual_emails: manualEmails,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/instagram/calendar"] });
      setIsAddDialogOpen(false);
      setEmailTemplateId("");
      setEmailSegmentId("");
      setEmailManualEmails("");
      toast({ title: "Email campaign scheduled" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to schedule email", description: error.message, variant: "destructive" });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest(`/api/instagram/scheduled/${id}`, "PATCH", { status: "cancelled" });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/instagram/calendar"] });
      setSelectedItem(null);
      toast({ title: "Post cancelled" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest(`/api/instagram/scheduled/${id}`, "DELETE");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/instagram/calendar"] });
      setSelectedItem(null);
      toast({ title: "Scheduled post deleted" });
    },
  });

  const cancelCampaignMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest(`/api/campaigns/${id}/cancel`, "POST");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/instagram/calendar"] });
      setSelectedItem(null);
      toast({ title: "Campaign cancelled" });
    },
  });

  const days = getCalendarDays(year, month);
  const dayPosts = calendarData?.days || {};
  const connections = connectionsData?.connections?.filter(c => c.isActive) || [];
  const availablePosts = postsData?.posts || [];
  const templates = templatesData?.templates || [];
  const segments = segmentsData?.segments || [];

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(year - 1); }
    else setMonth(month - 1);
  };

  const nextMonth = () => {
    if (month === 12) { setMonth(1); setYear(year + 1); }
    else setMonth(month + 1);
  };

  const goToday = () => {
    setYear(today.getFullYear());
    setMonth(today.getMonth() + 1);
  };

  const isToday = (day: number) =>
    day === today.getDate() && month === today.getMonth() + 1 && year === today.getFullYear();

  const openAddDialog = (day: number) => {
    setSelectedDay(day);
    setIsAddDialogOpen(true);
  };

  const getPostThumbnail = (post: SocialPost): string | null => {
    if (post.images?.length > 0 && post.images[0].resultImageUrl) return post.images[0].resultImageUrl;
    if (post.video?.resultImageUrl) return post.video.resultImageUrl;
    return null;
  };

  const getItemColor = (item: CalendarItem): string => {
    const colors = STATUS_COLORS[item.type] || STATUS_COLORS.instagram;
    return colors[item.status] || 'bg-gray-400';
  };

  const getItemIcon = (item: CalendarItem): React.ReactNode => {
    if (item.type === 'email') return <Mail className="h-3 w-3" />;
    return TYPE_ICONS[item.publishType || 'post'] || <Image className="h-3 w-3" />;
  };

  const getItemLabel = (item: CalendarItem): string => {
    const time = new Date(item.scheduledAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (item.type === 'email') return `${time} ${item.name || 'Email'}`;
    return time;
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-primary flex items-center gap-2">
            <CalendarDays className="h-6 w-6" />
            Content Calendar
          </h1>
          <p className="text-sm text-gray-500 mt-1">Schedule and track your Instagram content and email campaigns</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={goToday}>Today</Button>
          <Button variant="outline" size="icon" onClick={prevMonth}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-lg font-semibold w-40 text-center">{MONTH_NAMES[month - 1]} {year}</span>
          <Button variant="outline" size="icon" onClick={nextMonth}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
        {/* Day headers */}
        <div className="grid grid-cols-7 border-b">
          {DAYS_OF_WEEK.map((day) => (
            <div key={day} className="p-2 text-center text-xs font-medium text-gray-500 bg-gray-50">
              {day}
            </div>
          ))}
        </div>

        {/* Day cells */}
        <div className="grid grid-cols-7">
          {days.map((day, i) => {
            const itemsForDay = day ? (dayPosts[day] || []) : [];
            const isPast = day ? new Date(year, month - 1, day) < new Date(today.getFullYear(), today.getMonth(), today.getDate()) : false;

            return (
              <div
                key={i}
                className={`min-h-[100px] border-b border-r p-1.5 ${
                  day ? 'hover:bg-gray-50 cursor-pointer' : 'bg-gray-50/50'
                } ${isToday(day!) ? 'bg-blue-50/50' : ''}`}
                onClick={() => day && !isPast && openAddDialog(day)}
              >
                {day && (
                  <>
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-sm font-medium ${
                        isToday(day) ? 'bg-primary text-white w-6 h-6 rounded-full flex items-center justify-center' :
                        isPast ? 'text-gray-300' : 'text-gray-700'
                      }`}>
                        {day}
                      </span>
                      {!isPast && (
                        <button
                          className="w-5 h-5 rounded-full hover:bg-gray-200 flex items-center justify-center opacity-0 group-hover:opacity-100"
                          onClick={(e) => { e.stopPropagation(); openAddDialog(day); }}
                        >
                          <Plus className="h-3 w-3 text-gray-400" />
                        </button>
                      )}
                    </div>

                    {/* Items badges */}
                    <div className="space-y-0.5">
                      {itemsForDay.slice(0, 3).map((item: CalendarItem) => (
                        <div
                          key={item.id}
                          className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-white ${getItemColor(item)} cursor-pointer`}
                          onClick={(e) => { e.stopPropagation(); setSelectedItem(item); }}
                        >
                          {getItemIcon(item)}
                          <span className="truncate">{getItemLabel(item)}</span>
                        </div>
                      ))}
                      {itemsForDay.length > 3 && (
                        <button
                          className="text-[10px] text-blue-500 hover:text-blue-700 hover:underline pl-1 cursor-pointer"
                          onClick={(e) => { e.stopPropagation(); setDayDetailDay(day); }}
                        >
                          +{itemsForDay.length - 3} more
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-gray-500">
        <div className="flex items-center gap-1"><Instagram className="h-3 w-3" /> Instagram:</div>
        <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-blue-500" /> Scheduled</div>
        <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-yellow-500" /> Publishing</div>
        <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-green-500" /> Published</div>
        <div className="flex items-center gap-1 ml-4"><Mail className="h-3 w-3" /> Email:</div>
        <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-purple-500" /> Scheduled</div>
        <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Sending</div>
        <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-green-500" /> Completed</div>
        <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-red-500" /> Failed</div>
      </div>

      {/* Add Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5" />
              Schedule for {selectedDay && `${MONTH_NAMES[month - 1]} ${selectedDay}, ${year}`}
            </DialogTitle>
          </DialogHeader>

          {/* Tab selector */}
          <div className="flex border-b mb-4">
            <button
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                addTab === 'instagram'
                  ? 'border-purple-600 text-purple-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
              onClick={() => setAddTab('instagram')}
            >
              <Instagram className="h-4 w-4" /> Instagram Post
            </button>
            <button
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                addTab === 'email'
                  ? 'border-purple-600 text-purple-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
              onClick={() => setAddTab('email')}
            >
              <Mail className="h-4 w-4" /> Email Campaign
            </button>
          </div>

          {/* Instagram Tab */}
          {addTab === 'instagram' && (
            connections.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <Instagram className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                <p>No Instagram accounts connected.</p>
                <p className="text-sm">Go to Settings to connect your Instagram account.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Config row */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs">Time</Label>
                    <Input type="time" value={addTime} onChange={(e) => setAddTime(e.target.value)} className="h-9" />
                  </div>
                  <div>
                    <Label className="text-xs">Account</Label>
                    <Select value={addConnectionId} onValueChange={setAddConnectionId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        {connections.map(c => (
                          <SelectItem key={c.id} value={c.id}>@{c.instagramUsername || c.id}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Type</Label>
                    <Select value={addPublishType} onValueChange={setAddPublishType}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="post">Post</SelectItem>
                        <SelectItem value="reel">Reel</SelectItem>
                        <SelectItem value="carousel">Carousel</SelectItem>
                        <SelectItem value="story">Story</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {addPublishType === 'story' && (
                  <div className="flex items-start gap-2 p-2 rounded bg-yellow-50 border border-yellow-200 text-yellow-800 text-xs">
                    <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                    <span>Stories cannot be auto-published via Instagram API. You'll need to post manually.</span>
                  </div>
                )}

                {/* Content selection grid */}
                <div>
                  <Label className="text-xs mb-2 block">Select content to schedule:</Label>
                  <div className="grid grid-cols-3 gap-2 max-h-[40vh] overflow-y-auto">
                    {availablePosts.map((post) => {
                      const thumb = getPostThumbnail(post);
                      const isSelected = addPostId === post.id;
                      return (
                        <div
                          key={post.id}
                          className={`relative rounded-lg border-2 overflow-hidden cursor-pointer transition-all ${
                            isSelected ? 'border-purple-500 ring-2 ring-purple-200' : 'border-transparent hover:border-gray-300'
                          }`}
                          onClick={() => {
                            setAddPostId(post.id);
                            if (post.contentType === 'video') setAddPublishType('reel');
                            else if (post.contentType === 'carousel') setAddPublishType('carousel');
                            else if (post.contentType === 'story') setAddPublishType('story');
                            else setAddPublishType('post');
                          }}
                        >
                          <div className="aspect-square bg-gray-100">
                            {thumb ? (
                              <img src={thumb} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-300">
                                <Image className="h-8 w-8" />
                              </div>
                            )}
                          </div>
                          <div className="p-1.5">
                            <p className="text-[10px] text-gray-600 line-clamp-1">{post.caption || 'No caption'}</p>
                            <div className="flex items-center gap-1 mt-0.5">
                              <Badge variant="outline" className="text-[8px] px-1 py-0">{post.platform}</Badge>
                              <Badge variant="outline" className="text-[8px] px-1 py-0">{post.contentType}</Badge>
                            </div>
                          </div>
                          {isSelected && (
                            <div className="absolute top-1 right-1 w-5 h-5 rounded-full bg-purple-500 flex items-center justify-center">
                              <CheckCircle2 className="h-3 w-3 text-white" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {availablePosts.length === 0 && (
                      <div className="col-span-3 text-center py-8 text-gray-400 text-sm">
                        No social media content available. Use the AI Assistant to generate some.
                      </div>
                    )}
                  </div>
                </div>

                <Button
                  onClick={() => scheduleMutation.mutate()}
                  disabled={scheduleMutation.isPending || !addPostId || !addConnectionId || addPublishType === 'story'}
                  className="w-full bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700"
                >
                  {scheduleMutation.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <CalendarDays className="h-4 w-4 mr-1" />}
                  Schedule Post
                </Button>
              </div>
            )
          )}

          {/* Email Tab */}
          {addTab === 'email' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Time</Label>
                  <Input type="time" value={emailTime} onChange={(e) => setEmailTime(e.target.value)} className="h-9" />
                </div>
                <div>
                  <Label className="text-xs">Email Template</Label>
                  <Select value={emailTemplateId} onValueChange={setEmailTemplateId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select template" /></SelectTrigger>
                    <SelectContent>
                      {templates.map(t => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}{!t.sendgridTemplateId ? ' (not synced)' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {templates.length === 0 && (
                <div className="text-center py-4 text-gray-400 text-sm">
                  No email templates found. Create one in the Email Builder.
                </div>
              )}

              {/* Recipients */}
              <div>
                <Label className="text-xs mb-2 block">Recipients</Label>
                <div className="flex gap-2 mb-3">
                  <button
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      emailRecipientMode === 'segment'
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                    onClick={() => setEmailRecipientMode('segment')}
                  >
                    <Users className="h-3 w-3" /> Segment
                  </button>
                  <button
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      emailRecipientMode === 'manual'
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                    onClick={() => setEmailRecipientMode('manual')}
                  >
                    <Mail className="h-3 w-3" /> Manual Emails
                  </button>
                </div>

                {emailRecipientMode === 'segment' ? (
                  <Select value={emailSegmentId} onValueChange={setEmailSegmentId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select segment" /></SelectTrigger>
                    <SelectContent>
                      {segments.map(s => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} {s.userCount !== undefined ? `(${s.userCount})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Textarea
                    placeholder="Enter email addresses, separated by commas or new lines"
                    value={emailManualEmails}
                    onChange={(e) => setEmailManualEmails(e.target.value)}
                    className="h-20 text-sm"
                  />
                )}
              </div>

              {/* From fields */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">From Email (optional)</Label>
                  <Input
                    type="email"
                    placeholder="Default sender"
                    value={emailFromEmail}
                    onChange={(e) => setEmailFromEmail(e.target.value)}
                    className="h-9"
                  />
                </div>
                <div>
                  <Label className="text-xs">From Name (optional)</Label>
                  <Input
                    placeholder="Default name"
                    value={emailFromName}
                    onChange={(e) => setEmailFromName(e.target.value)}
                    className="h-9"
                  />
                </div>
              </div>

              <Button
                onClick={() => scheduleEmailMutation.mutate()}
                disabled={
                  scheduleEmailMutation.isPending ||
                  !emailTemplateId ||
                  (emailRecipientMode === 'segment' && !emailSegmentId) ||
                  (emailRecipientMode === 'manual' && !emailManualEmails.trim())
                }
                className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700"
              >
                {scheduleEmailMutation.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}
                Schedule Email Campaign
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Item Detail Dialog */}
      <Dialog open={!!selectedItem} onOpenChange={() => setSelectedItem(null)}>
        <DialogContent className="max-w-md">
          {selectedItem && selectedItem.type === 'instagram' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Instagram className="h-4 w-4" />
                  Scheduled {selectedItem.publishType}
                  <Badge variant={selectedItem.status === 'published' ? 'outline' : selectedItem.status === 'failed' ? 'destructive' : 'secondary'}>
                    {selectedItem.status}
                  </Badge>
                </DialogTitle>
              </DialogHeader>

              {selectedItem.thumbnail && (
                <img src={selectedItem.thumbnail} alt="" className="w-full rounded-lg" />
              )}

              <div className="space-y-2 text-sm">
                {selectedItem.post?.caption && (
                  <p className="text-gray-700 line-clamp-3">{selectedItem.post.caption}</p>
                )}

                <div className="flex items-center gap-2 text-gray-500">
                  <Clock className="h-4 w-4" />
                  {new Date(selectedItem.scheduledAt * 1000).toLocaleString()}
                </div>

                {selectedItem.connection && (
                  <div className="flex items-center gap-2 text-gray-500">
                    <Instagram className="h-4 w-4" />
                    @{selectedItem.connection.username}
                  </div>
                )}

                {selectedItem.error && (
                  <div className="p-2 rounded bg-red-50 border border-red-200 text-red-700 text-xs">
                    {selectedItem.error}
                  </div>
                )}

                {selectedItem.instagramPermalink && (
                  <a
                    href={selectedItem.instagramPermalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-purple-600 hover:underline text-sm"
                  >
                    <ExternalLink className="h-3 w-3" /> View on Instagram
                  </a>
                )}
              </div>

              <div className="flex gap-2 pt-2 border-t">
                {selectedItem.status === 'scheduled' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => cancelMutation.mutate(selectedItem.id)}
                    disabled={cancelMutation.isPending}
                  >
                    Cancel
                  </Button>
                )}
                {(selectedItem.status === 'cancelled' || selectedItem.status === 'failed') && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600"
                    onClick={() => deleteMutation.mutate(selectedItem.id)}
                    disabled={deleteMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4 mr-1" /> Delete
                  </Button>
                )}
              </div>
            </>
          )}

          {selectedItem && selectedItem.type === 'email' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  {selectedItem.name || 'Email Campaign'}
                  <Badge variant={
                    selectedItem.status === 'completed' ? 'outline' :
                    selectedItem.status === 'failed' ? 'destructive' :
                    'secondary'
                  }>
                    {selectedItem.status}
                  </Badge>
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-3 text-sm">
                {selectedItem.templateName && (
                  <div className="flex items-center gap-2 text-gray-600">
                    <Mail className="h-4 w-4 text-gray-400" />
                    <span>Template: <strong>{selectedItem.templateName}</strong></span>
                  </div>
                )}

                {selectedItem.segmentName && (
                  <div className="flex items-center gap-2 text-gray-600">
                    <Users className="h-4 w-4 text-gray-400" />
                    <span>Segment: <strong>{selectedItem.segmentName}</strong></span>
                  </div>
                )}

                {!selectedItem.segmentId && (selectedItem.manualEmailCount || 0) > 0 && (
                  <div className="flex items-center gap-2 text-gray-600">
                    <Mail className="h-4 w-4 text-gray-400" />
                    <span>{selectedItem.manualEmailCount} manual recipient{(selectedItem.manualEmailCount || 0) !== 1 ? 's' : ''}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 text-gray-500">
                  <Clock className="h-4 w-4" />
                  {new Date(selectedItem.scheduledAt * 1000).toLocaleString()}
                </div>

                {selectedItem.fromEmail && (
                  <div className="flex items-center gap-2 text-gray-500">
                    <Send className="h-4 w-4" />
                    {selectedItem.fromName ? `${selectedItem.fromName} <${selectedItem.fromEmail}>` : selectedItem.fromEmail}
                  </div>
                )}

                {/* Stats for sent campaigns */}
                {(selectedItem.status === 'completed' || selectedItem.status === 'sending') && (
                  <div className="grid grid-cols-3 gap-2 p-3 bg-gray-50 rounded-lg">
                    <div className="text-center">
                      <div className="text-lg font-bold text-gray-800">{selectedItem.totalEmails || 0}</div>
                      <div className="text-[10px] text-gray-500">Total</div>
                    </div>
                    <div className="text-center">
                      <div className="text-lg font-bold text-green-600">{selectedItem.sentCount || 0}</div>
                      <div className="text-[10px] text-gray-500">Sent</div>
                    </div>
                    <div className="text-center">
                      <div className="text-lg font-bold text-blue-600">
                        {(selectedItem.stats as any)?.opens || 0}
                      </div>
                      <div className="text-[10px] text-gray-500">Opens</div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-2 border-t">
                {selectedItem.status === 'scheduled' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => cancelCampaignMutation.mutate(selectedItem.id)}
                    disabled={cancelCampaignMutation.isPending}
                  >
                    Cancel Campaign
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Day Detail Dialog — shows all items for a day */}
      <Dialog open={dayDetailDay !== null} onOpenChange={() => setDayDetailDay(null)}>
        <DialogContent className="max-w-md max-h-[70vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5" />
              {dayDetailDay && `${MONTH_NAMES[month - 1]} ${dayDetailDay}, ${year}`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {dayDetailDay && (dayPosts[dayDetailDay] || []).map((item: CalendarItem) => (
              <div
                key={item.id}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-white ${getItemColor(item)} cursor-pointer hover:opacity-90 transition-opacity`}
                onClick={() => { setDayDetailDay(null); setSelectedItem(item); }}
              >
                {getItemIcon(item)}
                <span className="flex-1 truncate">{getItemLabel(item)}</span>
                <Badge variant="outline" className="text-white border-white/40 text-[10px]">
                  {item.status}
                </Badge>
              </div>
            ))}
            {dayDetailDay && (dayPosts[dayDetailDay] || []).length === 0 && (
              <p className="text-center text-gray-400 py-4 text-sm">No items scheduled</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
