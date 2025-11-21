import { QueryClient, QueryFunction } from "@tanstack/react-query";

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

export async function apiRequest(
  url: string,
  method: string,
  data?: unknown | undefined,
  headers?: Record<string, string>,
): Promise<Response> {
  const defaultHeaders: Record<string, string> = data ? { "Content-Type": "application/json" } : {};
  const res = await fetch(url, {
    method,
    headers: { ...defaultHeaders, ...headers },
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  await throwIfResNotOk(res);
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    // Handle single URL strings or array format with query params
    let url: string;
    if (queryKey.length === 1) {
      url = queryKey[0] as string;
    } else {
      const baseUrl = queryKey[0] as string;
      const params = queryKey[1];
      
      // If second element is an object, treat it as query parameters
      if (typeof params === "object" && params !== null && !Array.isArray(params)) {
        const searchParams = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined && value !== null && value !== "") {
            searchParams.append(key, String(value));
          }
        });
        const queryString = searchParams.toString();
        url = queryString ? `${baseUrl}?${queryString}` : baseUrl;
      } else {
        // Otherwise join with /
        url = queryKey.join("/");
      }
    }
    
    const res = await fetch(url, {
      credentials: "include",
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
