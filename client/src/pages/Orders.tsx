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
import { Badge } from "@/components/ui/badge";
import { Search, ShoppingCart, DollarSign, Users, TrendingUp, ChevronLeft, ChevronRight, Package, ExternalLink } from "lucide-react";
import { format } from "date-fns";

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

export default function Orders() {
  const [page, setPage] = useState(1);
  const [emailSearch, setEmailSearch] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [loyaltyOnlyFilter, setLoyaltyOnlyFilter] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const { data, isLoading } = useQuery<OrdersResponse>({
    queryKey: ["/api/pixel/orders", page, emailSearch, statusFilter, countryFilter, loyaltyOnlyFilter],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: "50",
        ...(emailSearch && { email: emailSearch }),
        ...(statusFilter && { status: statusFilter }),
        ...(countryFilter && { country: countryFilter }),
        ...(loyaltyOnlyFilter && { loyaltyOnly: "true" }),
      });
      const res = await fetch(`/api/pixel/orders?${params}`);
      return res.json();
    },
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
    <div className="container mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900" data-testid="text-page-title">Pixel Orders</h1>
          <p className="text-gray-600">Orders collected from your e-commerce tracking pixel</p>
        </div>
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
            
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v === "all" ? "" : v); setPage(1); }}>
              <SelectTrigger className="w-[150px]" data-testid="select-status">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="matched">Matched</SelectItem>
                <SelectItem value="unmatched">Unmatched</SelectItem>
              </SelectContent>
            </Select>

            <Select value={countryFilter} onValueChange={(v) => { setCountryFilter(v === "all" ? "" : v); setPage(1); }}>
              <SelectTrigger className="w-[150px]" data-testid="select-country">
                <SelectValue placeholder="Country" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Countries</SelectItem>
                <SelectItem value="RS">Serbia (RS)</SelectItem>
                <SelectItem value="HR">Croatia (HR)</SelectItem>
                <SelectItem value="SI">Slovenia (SI)</SelectItem>
                <SelectItem value="BG">Bulgaria (BG)</SelectItem>
                <SelectItem value="RO">Romania (RO)</SelectItem>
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
