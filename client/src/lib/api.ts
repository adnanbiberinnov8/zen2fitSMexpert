import { apiRequest } from "./queryClient";

export async function fetchDashboardStats() {
  const response = await apiRequest("GET", "/api/dashboard/stats");
  return response.json();
}

export async function fetchUsers(limit = 100, skip = 0) {
  const response = await apiRequest("GET", `/api/users?limit=${limit}&skip=${skip}`);
  return response.json();
}

export async function fetchUser(id: string) {
  const response = await apiRequest("GET", `/api/users/${id}`);
  return response.json();
}

export async function createUser(userData: any) {
  const response = await apiRequest("POST", "/api/users", userData);
  return response.json();
}

export async function updateUser(id: string, updates: any) {
  const response = await apiRequest("PUT", `/api/users/${id}`, updates);
  return response.json();
}

export async function fetchUserHistory(id: string, limit = 100) {
  const response = await apiRequest("GET", `/api/users/${id}/history?limit=${limit}`);
  return response.json();
}

export async function fetchUserEvents(id: string, limit = 50) {
  const response = await apiRequest("GET", `/api/users/${id}/events?limit=${limit}`);
  return response.json();
}

export async function fetchUserPurchases(id: string, limit = 50) {
  const response = await apiRequest("GET", `/api/users/${id}/purchases?limit=${limit}`);
  return response.json();
}

export async function fetchUserFinancial(id: string) {
  const response = await apiRequest("GET", `/api/users/${id}/financial`);
  return response.json();
}

export async function fetchSegments(limit = 100, skip = 0) {
  const response = await apiRequest("GET", `/api/segments?limit=${limit}&skip=${skip}`);
  return response.json();
}

export async function fetchSegment(id: string) {
  const response = await apiRequest("GET", `/api/segments/${id}`);
  return response.json();
}

export async function createSegment(segmentData: any) {
  const response = await apiRequest("POST", "/api/segments", segmentData);
  return response.json();
}

export async function updateSegment(id: string, updates: any) {
  const response = await apiRequest("PUT", `/api/segments/${id}`, updates);
  return response.json();
}

export async function deleteSegment(id: string) {
  const response = await apiRequest("DELETE", `/api/segments/${id}`);
  return response.json();
}

export async function previewSegment(rules: any[]) {
  const response = await apiRequest("POST", "/api/segments/preview", { rules });
  return response.json();
}

export async function recalculateSegments() {
  const response = await apiRequest("POST", "/api/segments/recalculate");
  return response.json();
}

export async function enrichContactsFromSheets(sheetUrl?: string, overrideExisting?: boolean) {
  const response = await apiRequest("POST", "/api/users/enrich-from-sheets", {
    ...(sheetUrl && { sheetUrl }),
    ...(overrideExisting !== undefined && { overrideExisting })
  });
  return response.json();
}

export async function fetchSendGridStatus() {
  const response = await apiRequest("GET", "/api/sendgrid/status");
  return response.json();
}

export async function fetchSendGridLists() {
  const response = await apiRequest("GET", "/api/sendgrid/lists");
  return response.json();
}

export async function createSendGridList(name: string, segmentId?: string) {
  const response = await apiRequest("POST", "/api/sendgrid/create-list", { name, segmentId });
  return response.json();
}

export async function exportUsers(format = 'json') {
  const response = await fetch(`/api/export/users?format=${format}`);
  if (format === 'csv') {
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'users.csv';
    a.click();
    window.URL.revokeObjectURL(url);
    return { success: true };
  } else {
    return response.json();
  }
}

export async function exportSegment(id: string, format = 'json') {
  try {
    const response = await fetch(`/api/export/segments/${id}?format=${format}`);
    
    if (!response.ok) {
      const errorData = await response.json();
      return { success: false, error: errorData.error || `HTTP ${response.status}` };
    }
    
    if (format === 'csv') {
      const blob = await response.blob();
      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `segment_${id}.csv`;
      
      // Extract filename from Content-Disposition header if available
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename=(.+)/);
        if (filenameMatch) {
          filename = filenameMatch[1].replace(/['"]/g, '');
        }
      }
      
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a); // Required for Firefox
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      
      return { success: true };
    } else {
      return response.json();
    }
  } catch (error) {
    console.error('Export error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error occurred' 
    };
  }
}
