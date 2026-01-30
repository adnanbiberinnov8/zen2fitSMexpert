import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Badge } from "@/components/ui/badge";
import { Search, ShoppingCart, DollarSign, Users, TrendingUp, ChevronLeft, ChevronRight, Package, Calendar as CalendarIcon, Radio, X } from "lucide-react";
import { format, startOfDay, endOfDay, subDays } from "date-fns";
import { cn } from "@/lib/utils";

interface OrderItem {
  sku: string;
  name: string;
  price: number;
  quantity: number;
  category?: string;
}

interface Order {
  _id: string;
  orderId: string;
  orderNumber?: string;
  email: string;
  emailLower: string;
  loyaltyUserId?: string;
  loyaltyUserEmail?: string;
  totalPrice: number;
  discount: number;
  shippingFee?: number;
  quantity: number;
  currency: string;
  country: string;
  items: OrderItem[];
  dateTime: string;
  coupons: string[];
  source: string;
  status: 'received' | 'matched' | 'unmatched';
  createdAt: string;
}

interface OrdersResponse {
  orders: Order[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
  stats: {
    totalRevenue: number;
    totalDiscount: number;
    totalOrders: number;
    matchedOrders: number;
    avgOrderValue: number;
  };
}

type DatePreset = 'today' | 'yesterday' | 'last7days' | 'last30days' | 'custom' | 'all';

export default function Orders() {
  const [page, setPage] = useState(1);
  const [emailSearch, setEmailSearch] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [loyaltyOnlyFilter, setLoyaltyOnlyFilter] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [startDate, setStartDate] = useState<Date | undefined>(startOfDay(new Date()));
  const [endDate, setEndDate] = useState<Date | undefined>(endOfDay(new Date()));
  const [isLiveMode, setIsLiveMode] = useState(true);
  const [fromCalendarOpen, setFromCalendarOpen] = useState(false);
  const [toCalendarOpen, setToCalendarOpen] = useState(false);

  const applyDatePreset = (preset: DatePreset) => {
    const now = new Date();
    setDatePreset(preset);
    setPage(1);
    
    switch (preset) {
      case 'today':
        setStartDate(startOfDay(now));
        setEndDate(endOfDay(now));
        setIsLiveMode(true);
        break;
      case 'yesterday':
        const yesterday = subDays(now, 1);
        setStartDate(startOfDay(yesterday));
        setEndDate(endOfDay(yesterday));
        setIsLiveMode(false);
        break;
      case 'last7days':
        setStartDate(startOfDay(subDays(now, 6)));
        setEndDate(endOfDay(now));
        setIsLiveMode(false);
        break;
      case 'last30days':
        setStartDate(startOfDay(subDays(now, 29)));
        setEndDate(endOfDay(now));
        setIsLiveMode(false);
        break;
      case 'all':
        setStartDate(undefined);
        setEndDate(undefined);
        setIsLiveMode(false);
        break;
      case 'custom':
        setIsLiveMode(false);
        break;
    }
  };

  const handleCustomDateChange = (type: 'start' | 'end', date: Date | undefined) => {
    setDatePreset('custom');
    setIsLiveMode(false);
    if (type === 'start') {
      setStartDate(date ? startOfDay(date) : undefined);
      setFromCalendarOpen(false);
    } else {
      setEndDate(date ? endOfDay(date) : undefined);
      setToCalendarOpen(false);
    }
    setPage(1);
  };


  const { data, isLoading, dataUpdatedAt } = useQuery<OrdersResponse>({
    queryKey: ["/api/pixel/orders", page, emailSearch, countryFilter, loyaltyOnlyFilter, startDate?.toISOString(), endDate?.toISOString()],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: "50",
        ...(emailSearch && { email: emailSearch }),
        ...(countryFilter && { country: countryFilter }),
        ...(loyaltyOnlyFilter && { loyaltyOnly: "true" }),
      });
      if (startDate) {
        params.set("startDate", startDate.toISOString());
      }
      if (endDate) {
        params.set("endDate", endDate.toISOString());
      }
      const res = await fetch(`/api/pixel/orders?${params}`);
      return res.json();
    },
    refetchInterval: isLiveMode ? 10000 : false,
  });

  const handleSearch = () => {
    setEmailSearch(emailInput);
    setPage(1);
  };

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'EUR',
    }).format(amount);
  };

  const stats = data?.stats || {
    totalRevenue: 0,
    totalDiscount: 0,
    totalOrders: 0,
    matchedOrders: 0,
    avgOrderValue: 0,
  };

  const matchRate = stats.totalOrders > 0 
    ? ((stats.matchedOrders / stats.totalOrders) * 100).toFixed(1)
    : "0";

  return (
    <div className="container mx-auto px-4 sm:px-6 py-4 sm:py-6">
      <div className="mb-6">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900" data-testid="text-page-title">Pixel Orders</h1>
        <p className="text-sm sm:text-base text-gray-600">Orders collected from your e-commerce tracking pixel</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Total Revenue</p>
                <p className="text-2xl font-bold" data-testid="text-total-revenue">
                  {formatCurrency(stats.totalRevenue, 'EUR')}
                </p>
              </div>
              <DollarSign className="h-8 w-8 text-green-500" />
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Total Orders</p>
                <p className="text-2xl font-bold" data-testid="text-total-orders">
                  {stats.totalOrders.toLocaleString()}
                </p>
              </div>
              <ShoppingCart className="h-8 w-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Avg Order Value</p>
                <p className="text-2xl font-bold" data-testid="text-aov">
                  {formatCurrency(stats.avgOrderValue, 'EUR')}
                </p>
              </div>
              <TrendingUp className="h-8 w-8 text-purple-500" />
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Match Rate</p>
                <p className="text-2xl font-bold" data-testid="text-match-rate">
                  {matchRate}%
                </p>
                <p className="text-xs text-gray-400">{stats.matchedOrders} matched</p>
              </div>
              <Users className="h-8 w-8 text-orange-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-sm font-medium text-gray-700 mr-2">Date Range:</span>
              <Button
                variant={datePreset === 'today' ? 'default' : 'outline'}
                size="sm"
                onClick={() => applyDatePreset('today')}
                className={cn(datePreset === 'today' && isLiveMode && "bg-green-600 hover:bg-green-700")}
                data-testid="button-today"
              >
                {datePreset === 'today' && isLiveMode && <Radio className="h-3 w-3 mr-1 animate-pulse" />}
                Today {datePreset === 'today' && isLiveMode && "(Live)"}
              </Button>
              <Button
                variant={datePreset === 'yesterday' ? 'default' : 'outline'}
                size="sm"
                onClick={() => applyDatePreset('yesterday')}
                data-testid="button-yesterday"
              >
                Yesterday
              </Button>
              <Button
                variant={datePreset === 'last7days' ? 'default' : 'outline'}
                size="sm"
                onClick={() => applyDatePreset('last7days')}
                data-testid="button-last7days"
              >
                Last 7 Days
              </Button>
              <Button
                variant={datePreset === 'last30days' ? 'default' : 'outline'}
                size="sm"
                onClick={() => applyDatePreset('last30days')}
                data-testid="button-last30days"
              >
                Last 30 Days
              </Button>
              <Button
                variant={datePreset === 'all' ? 'default' : 'outline'}
                size="sm"
                onClick={() => applyDatePreset('all')}
                data-testid="button-all-time"
              >
                All Time
              </Button>
              
              <div className="flex items-center gap-2 ml-4">
                <Popover open={fromCalendarOpen} onOpenChange={setFromCalendarOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className={cn(
                        "w-[130px] justify-start text-left font-normal",
                        !startDate && "text-muted-foreground"
                      )}
                      data-testid="button-from-date"
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {startDate ? format(startDate, "MMM d, yyyy") : "From"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={startDate}
                      onSelect={(date) => handleCustomDateChange('start', date)}
                      disabled={(date) => date > new Date()}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                <span className="text-gray-500">to</span>
                <Popover open={toCalendarOpen} onOpenChange={setToCalendarOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className={cn(
                        "w-[130px] justify-start text-left font-normal",
                        !endDate && "text-muted-foreground"
                      )}
                      data-testid="button-to-date"
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {endDate ? format(endDate, "MMM d, yyyy") : "To"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={endDate}
                      onSelect={(date) => handleCustomDateChange('end', date)}
                      disabled={(date) => date > new Date() || (startDate ? date < startDate : false)}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                {(startDate || endDate) && datePreset === 'custom' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => applyDatePreset('all')}
                    className="px-2"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-4">
              <div className="flex gap-2 flex-1 min-w-[200px]">
                <Input
                  placeholder="Search by email..."
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  data-testid="input-email-search"
                />
                <Button onClick={handleSearch} data-testid="button-search">
                  <Search className="h-4 w-4" />
                </Button>
              </div>
              
              <Select value={countryFilter} onValueChange={(v) => { setCountryFilter(v === "all" ? "" : v); setPage(1); }}>
                <SelectTrigger className="w-[150px]" data-testid="select-country">
                  <SelectValue placeholder="Country" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Countries</SelectItem>
                  <SelectItem value="sr">Serbia (SR)</SelectItem>
                  <SelectItem value="hr">Croatia (HR)</SelectItem>
                  <SelectItem value="sl">Slovenia (SL)</SelectItem>
                  <SelectItem value="bg">Bulgaria (BG)</SelectItem>
                  <SelectItem value="ro">Romania (RO)</SelectItem>
                </SelectContent>
              </Select>

              <Button 
                variant={loyaltyOnlyFilter ? "default" : "outline"}
                onClick={() => { setLoyaltyOnlyFilter(!loyaltyOnlyFilter); setPage(1); }}
                data-testid="button-loyalty-only"
              >
                <Users className="h-4 w-4 mr-2" />
                Loyalty Only
              </Button>
            </div>

            {isLiveMode && (
              <div className="flex items-center gap-2 text-sm text-green-600">
                <Radio className="h-3 w-3 animate-pulse" />
                <span>Live mode - auto-refreshing every 10 seconds</span>
                <span className="text-gray-400 text-xs">
                  (Last updated: {dataUpdatedAt ? format(new Date(dataUpdatedAt), "HH:mm:ss") : "..."})
                </span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            Orders
            {data?.pagination && (
              <span className="text-sm font-normal text-gray-500">
                ({data.pagination.total.toLocaleString()} total)
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-10">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900"></div>
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order ID</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Items</TableHead>
                    <TableHead>Country</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data?.orders?.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-10 text-gray-500">
                        No orders found. Orders will appear here once your pixel starts collecting data.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data?.orders?.map((order) => (
                      <TableRow key={order._id} data-testid={`row-order-${order._id}`}>
                        <TableCell className="font-mono text-sm">{order.orderId}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span>{order.email}</span>
                            {order.loyaltyUserId && (
                              <Badge variant="secondary" className="text-xs">Loyalty</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{format(new Date(order.dateTime), "MMM d, yyyy HH:mm")}</TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            {order.discount > 0 ? (
                              <>
                                <span className="text-sm text-gray-400 line-through">
                                  {formatCurrency(order.totalPrice + order.discount, order.currency)}
                                </span>
                                <span className="font-medium text-green-600">
                                  {formatCurrency(order.totalPrice, order.currency)}
                                </span>
                              </>
                            ) : (
                              <span className="font-medium">
                                {formatCurrency(order.totalPrice, order.currency)}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{order.quantity}</TableCell>
                        <TableCell>{order.country}</TableCell>
                        <TableCell>
                          <Badge 
                            variant={order.status === 'matched' ? 'default' : 'outline'}
                            className={order.status === 'matched' ? 'bg-green-500' : ''}
                          >
                            {order.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedOrder(order)}
                            data-testid={`button-view-order-${order._id}`}
                          >
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>

              {data?.pagination && data.pagination.pages > 1 && (
                <div className="flex items-center justify-between mt-4">
                  <p className="text-sm text-gray-500">
                    Page {data.pagination.page} of {data.pagination.pages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage(Math.max(1, page - 1))}
                      disabled={page <= 1}
                      data-testid="button-prev-page"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage(Math.min(data.pagination.pages, page + 1))}
                      disabled={page >= data.pagination.pages}
                      data-testid="button-next-page"
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedOrder} onOpenChange={() => setSelectedOrder(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              Order Details - {selectedOrder?.orderId}
            </DialogTitle>
          </DialogHeader>
          
          {selectedOrder && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">Customer Email</p>
                  <p className="font-medium">{selectedOrder.email}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Order Date</p>
                  <p className="font-medium">{format(new Date(selectedOrder.dateTime), "PPpp")}</p>
                </div>
                {selectedOrder.orderNumber && (
                  <div>
                    <p className="text-sm text-gray-500">Order Number</p>
                    <p className="font-medium">{selectedOrder.orderNumber}</p>
                  </div>
                )}
                <div>
                  <p className="text-sm text-gray-500">Total Price</p>
                  <p className="font-medium text-lg">{formatCurrency(selectedOrder.totalPrice, selectedOrder.currency)}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Discount</p>
                  <p className="font-medium text-green-600">{formatCurrency(selectedOrder.discount, selectedOrder.currency)}</p>
                </div>
                {selectedOrder.shippingFee !== undefined && selectedOrder.shippingFee !== null && (
                  <div>
                    <p className="text-sm text-gray-500">Shipping Fee</p>
                    <p className="font-medium">{formatCurrency(selectedOrder.shippingFee, selectedOrder.currency)}</p>
                  </div>
                )}
                <div>
                  <p className="text-sm text-gray-500">Country</p>
                  <p className="font-medium">{selectedOrder.country}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Status</p>
                  <Badge 
                    variant={selectedOrder.status === 'matched' ? 'default' : 'outline'}
                    className={selectedOrder.status === 'matched' ? 'bg-green-500' : ''}
                  >
                    {selectedOrder.status}
                  </Badge>
                </div>
              </div>

              {selectedOrder.loyaltyUserId && (
                <div className="bg-green-50 p-4 rounded-lg">
                  <p className="text-sm text-green-700 font-medium">Matched to Loyalty Customer</p>
                  <p className="text-sm text-green-600">User ID: {selectedOrder.loyaltyUserId}</p>
                </div>
              )}

              {selectedOrder.coupons && selectedOrder.coupons.length > 0 && (
                <div>
                  <p className="text-sm text-gray-500 mb-2">Coupons Used</p>
                  <div className="flex gap-2 flex-wrap">
                    {selectedOrder.coupons.map((coupon, i) => (
                      <Badge key={i} variant="outline">{coupon}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {selectedOrder.items && selectedOrder.items.length > 0 && (
                <div>
                  <p className="text-sm text-gray-500 mb-2">Order Items ({selectedOrder.items.length})</p>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>SKU</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Price</TableHead>
                        <TableHead>Qty</TableHead>
                        <TableHead>Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedOrder.items.map((item, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-mono text-sm">{item.sku}</TableCell>
                          <TableCell>{item.name}</TableCell>
                          <TableCell>{formatCurrency(item.price, selectedOrder.currency)}</TableCell>
                          <TableCell>{item.quantity}</TableCell>
                          <TableCell>{formatCurrency(item.price * item.quantity, selectedOrder.currency)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
