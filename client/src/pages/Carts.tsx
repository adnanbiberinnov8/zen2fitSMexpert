import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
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
import { Search, ShoppingCart, DollarSign, Clock, CheckCircle, XCircle, ChevronLeft, ChevronRight, AlertCircle, Trash2 } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";

interface CartItem {
  sku: string;
  name: string;
  price: number;
  quantity: number;
  category?: string;
}

interface Cart {
  _id: string;
  orderNumber: string;
  email?: string;
  emailLower?: string;
  loyaltyUserId?: string;
  items: CartItem[];
  cartTotal: number;
  currency: string;
  country?: string;
  status: 'active' | 'converted' | 'abandoned';
  convertedOrderId?: string;
  source: string;
  createdAt: string;
  updatedAt: string;
  convertedAt?: string;
}

interface CartsResponse {
  carts: Cart[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
  stats: {
    active?: { count: number; totalValue: number };
    converted?: { count: number; totalValue: number };
    abandoned?: { count: number; totalValue: number };
  };
}

export default function Carts() {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [emailSearch, setEmailSearch] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedCart, setSelectedCart] = useState<Cart | null>(null);

  const { data, isLoading, refetch } = useQuery<CartsResponse>({
    queryKey: ["/api/pixel/carts", page, emailSearch, statusFilter],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: "50",
        ...(emailSearch && { email: emailSearch }),
        ...(statusFilter && { status: statusFilter }),
      });
      const res = await fetch(`/api/pixel/carts?${params}`);
      return res.json();
    },
  });

  const deleteCartMutation = useMutation({
    mutationFn: async (cartId: string) => {
      const res = await fetch(`/api/pixel/carts/${cartId}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Failed to delete cart');
      return res.json();
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Cart deleted successfully",
      });
      setSelectedCart(null);
      queryClient.invalidateQueries({ queryKey: ["/api/pixel/carts"] });
      refetch();
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to delete cart",
        variant: "destructive",
      });
    }
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ cartId, status }: { cartId: string; status: string }) => {
      const res = await fetch(`/api/pixel/carts/${cartId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (!res.ok) throw new Error('Failed to update cart status');
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: "Success",
        description: `Cart status updated to ${data.cart.status}`,
      });
      setSelectedCart(data.cart);
      queryClient.invalidateQueries({ queryKey: ["/api/pixel/carts"] });
      refetch();
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to update cart status",
        variant: "destructive",
      });
    }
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

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200"><Clock className="h-3 w-3 mr-1" />Active</Badge>;
      case 'converted':
        return <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200"><CheckCircle className="h-3 w-3 mr-1" />Converted</Badge>;
      case 'abandoned':
        return <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200"><XCircle className="h-3 w-3 mr-1" />Abandoned</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const stats = data?.stats || {};
  const activeCount = stats.active?.count || 0;
  const activeValue = stats.active?.totalValue || 0;
  const convertedCount = stats.converted?.count || 0;
  const convertedValue = stats.converted?.totalValue || 0;
  const abandonedCount = stats.abandoned?.count || 0;
  const abandonedValue = stats.abandoned?.totalValue || 0;

  return (
    <div className="container mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900" data-testid="text-page-title">Pixel Carts</h1>
          <p className="text-gray-600">Shopping carts collected from your e-commerce tracking pixel</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Active Carts</p>
                <p className="text-2xl font-bold text-blue-600" data-testid="text-active-carts">
                  {activeCount.toLocaleString()}
                </p>
                <p className="text-xs text-gray-400">{formatCurrency(activeValue, 'EUR')} total</p>
              </div>
              <Clock className="h-8 w-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Converted Carts</p>
                <p className="text-2xl font-bold text-green-600" data-testid="text-converted-carts">
                  {convertedCount.toLocaleString()}
                </p>
                <p className="text-xs text-gray-400">{formatCurrency(convertedValue, 'EUR')} total</p>
              </div>
              <CheckCircle className="h-8 w-8 text-green-500" />
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Abandoned Carts</p>
                <p className="text-2xl font-bold text-red-600" data-testid="text-abandoned-carts">
                  {abandonedCount.toLocaleString()}
                </p>
                <p className="text-xs text-gray-400">{formatCurrency(abandonedValue, 'EUR')} total</p>
              </div>
              <AlertCircle className="h-8 w-8 text-red-500" />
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
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="converted">Converted</SelectItem>
                <SelectItem value="abandoned">Abandoned</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900"></div>
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order Number</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Items</TableHead>
                    <TableHead>Cart Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead>Updated</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data?.carts.map((cart) => (
                    <TableRow 
                      key={cart._id} 
                      className="cursor-pointer hover:bg-gray-50"
                      onClick={() => setSelectedCart(cart)}
                      data-testid={`row-cart-${cart._id}`}
                    >
                      <TableCell className="font-mono text-sm">{cart.orderNumber}</TableCell>
                      <TableCell>{cart.email || <span className="text-gray-400">No email</span>}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{cart.items.length} items</Badge>
                      </TableCell>
                      <TableCell className="font-medium">
                        {formatCurrency(cart.cartTotal, cart.currency)}
                      </TableCell>
                      <TableCell>{getStatusBadge(cart.status)}</TableCell>
                      <TableCell className="text-sm text-gray-500">
                        {formatDistanceToNow(new Date(cart.createdAt), { addSuffix: true })}
                      </TableCell>
                      <TableCell className="text-sm text-gray-500">
                        {formatDistanceToNow(new Date(cart.updatedAt), { addSuffix: true })}
                      </TableCell>
                    </TableRow>
                  ))}
                  {(!data?.carts || data.carts.length === 0) && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-gray-500">
                        <ShoppingCart className="h-12 w-12 mx-auto mb-2 text-gray-300" />
                        No carts found
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>

              {data?.pagination && data.pagination.pages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <p className="text-sm text-gray-500">
                    Showing {((page - 1) * 50) + 1} - {Math.min(page * 50, data.pagination.total)} of {data.pagination.total} carts
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage(Math.max(1, page - 1))}
                      disabled={page === 1}
                      data-testid="button-prev-page"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="text-sm text-gray-600">
                      Page {page} of {data.pagination.pages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage(Math.min(data.pagination.pages, page + 1))}
                      disabled={page === data.pagination.pages}
                      data-testid="button-next-page"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedCart} onOpenChange={() => setSelectedCart(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <DialogTitle className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5" />
                Cart Details
              </DialogTitle>
              {selectedCart && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    if (confirm('Are you sure you want to delete this cart? This action cannot be undone.')) {
                      deleteCartMutation.mutate(selectedCart._id);
                    }
                  }}
                  disabled={deleteCartMutation.isPending}
                  data-testid="button-delete-cart"
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  {deleteCartMutation.isPending ? 'Deleting...' : 'Delete'}
                </Button>
              )}
            </div>
          </DialogHeader>
          
          {selectedCart && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">Order Number</p>
                  <p className="font-mono">{selectedCart.orderNumber}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Status</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {getStatusBadge(selectedCart.status)}
                    <div className="flex gap-1">
                      {selectedCart.status !== 'active' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => updateStatusMutation.mutate({ cartId: selectedCart._id, status: 'active' })}
                          disabled={updateStatusMutation.isPending}
                          className="text-blue-600 border-blue-200 hover:bg-blue-50"
                          data-testid="button-set-active"
                        >
                          <Clock className="h-3 w-3 mr-1" />
                          Set Active
                        </Button>
                      )}
                      {selectedCart.status !== 'abandoned' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => updateStatusMutation.mutate({ cartId: selectedCart._id, status: 'abandoned' })}
                          disabled={updateStatusMutation.isPending}
                          className="text-red-600 border-red-200 hover:bg-red-50"
                          data-testid="button-set-abandoned"
                        >
                          <XCircle className="h-3 w-3 mr-1" />
                          Set Abandoned
                        </Button>
                      )}
                      {selectedCart.status !== 'converted' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => updateStatusMutation.mutate({ cartId: selectedCart._id, status: 'converted' })}
                          disabled={updateStatusMutation.isPending}
                          className="text-green-600 border-green-200 hover:bg-green-50"
                          data-testid="button-set-converted"
                        >
                          <CheckCircle className="h-3 w-3 mr-1" />
                          Set Converted
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Email</p>
                  <p>{selectedCart.email || 'Not provided'}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Cart Total</p>
                  <p className="font-bold text-lg">
                    {formatCurrency(selectedCart.cartTotal, selectedCart.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Created</p>
                  <p>{format(new Date(selectedCart.createdAt), 'PPpp')}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Last Updated</p>
                  <p>{format(new Date(selectedCart.updatedAt), 'PPpp')}</p>
                </div>
                {selectedCart.convertedAt && (
                  <div>
                    <p className="text-sm text-gray-500">Converted At</p>
                    <p>{format(new Date(selectedCart.convertedAt), 'PPpp')}</p>
                  </div>
                )}
                {selectedCart.country && (
                  <div>
                    <p className="text-sm text-gray-500">Country</p>
                    <p>{selectedCart.country}</p>
                  </div>
                )}
              </div>

              <div>
                <p className="text-sm text-gray-500 mb-2">Cart Items ({selectedCart.items.length})</p>
                <div className="border rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>SKU</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead className="text-right">Price</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedCart.items.map((item, idx) => (
                        <TableRow key={idx}>
                          <TableCell className="font-mono text-sm">{item.sku}</TableCell>
                          <TableCell>{item.name}</TableCell>
                          <TableCell className="text-right">
                            {formatCurrency(item.price, selectedCart.currency)}
                          </TableCell>
                          <TableCell className="text-right">{item.quantity}</TableCell>
                          <TableCell className="text-right font-medium">
                            {formatCurrency(item.price * item.quantity, selectedCart.currency)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
