import { apiRequest } from "./queryClient";

export async function fetchDashboardStats() {
  const response = await apiRequest("/api/dashboard/stats", "GET");
  return response.json();
}

export async function fetchUsers(limit = 100, skip = 0) {
  const response = await apiRequest(`/api/users?limit=${limit}&skip=${skip}`, "GET");
  return response.json();
}

export async function fetchUser(id: string) {
  const response = await apiRequest(`/api/users/${id}`, "GET");
  return response.json();
}

export async function createUser(userData: any) {
  const response = await apiRequest("/api/users", "POST", userData);
  return response.json();
}

export async function updateUser(id: string, updates: any) {
  const response = await apiRequest(`/api/users/${id}`, "PUT", updates);
  return response.json();
}

export async function fetchUserHistory(id: string, limit = 100) {
  const response = await apiRequest(`/api/users/${id}/history?limit=${limit}`, "GET");
  return response.json();
}

export async function fetchUserEvents(id: string, limit = 50) {
  const response = await apiRequest(`/api/users/${id}/events?limit=${limit}`, "GET");
  return response.json();
}

export async function fetchUserPurchases(id: string, limit = 50) {
  const response = await apiRequest(`/api/users/${id}/purchases?limit=${limit}`, "GET");
  return response.json();
}

export async function fetchUserFinancial(id: string) {
  const response = await apiRequest(`/api/users/${id}/financial`, "GET");
  return response.json();
}

export async function fetchSegments(limit = 100, skip = 0) {
  const response = await apiRequest(`/api/segments?limit=${limit}&skip=${skip}`, "GET");
  return response.json();
}

export async function fetchSegment(id: string) {
  const response = await apiRequest(`/api/segments/${id}`, "GET");
  return response.json();
}

export async function createSegment(segmentData: any) {
  const response = await apiRequest("/api/segments", "POST", segmentData);
  return response.json();
}

export async function updateSegment(id: string, updates: any) {
  const response = await apiRequest(`/api/segments/${id}`, "PUT", updates);
  return response.json();
}

export async function deleteSegment(id: string) {
  const response = await apiRequest(`/api/segments/${id}`, "DELETE");
  return response.json();
}

export async function previewSegment(rules: any[]) {
  const response = await apiRequest("/api/segments/preview", "POST", { rules });
  return response.json();
}

export async function recalculateSegments() {
  const response = await apiRequest("/api/segments/recalculate", "POST");
  return response.json();
}

export async function recalculateSegment(id: string) {
  const response = await apiRequest(`/api/segments/${id}/recalculate`, "POST");
  return response.json();
}

export async function enrichContactsFromSheets(sheetUrl?: string, overrideExisting?: boolean) {
  const response = await apiRequest("/api/users/enrich-from-sheets", "POST", {
    ...(sheetUrl && { sheetUrl }),
    ...(overrideExisting !== undefined && { overrideExisting })
  });
  return response.json();
}

export async function fetchSendGridStatus() {
  const response = await apiRequest("/api/sendgrid/status", "GET");
  return response.json();
}

export async function fetchSendGridLists() {
  const response = await apiRequest("/api/sendgrid/lists", "GET");
  return response.json();
}

export async function createSendGridList(name: string, segmentId?: string) {
  const response = await apiRequest("/api/sendgrid/create-list", "POST", { name, segmentId });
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

export async function startActiveCampaignExport(segmentId: string) {
  try {
    const response = await apiRequest(`/api/export/activecampaign/${segmentId}`, "POST");
    return response.json();
  } catch (error) {
    console.error('ActiveCampaign export error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to start export' 
    };
  }
}

export async function startCsvExportJob(segmentId: string) {
  try {
    const response = await apiRequest(`/api/csv-export/segments/${segmentId}`, "POST");
    return response.json();
  } catch (error) {
    console.error('CSV export job error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to start CSV export job' 
    };
  }
}

export async function getActiveCampaignExportStatus(jobId: string) {
  try {
    const response = await apiRequest(`/api/export/activecampaign/jobs/${jobId}`, "GET");
    return response.json();
  } catch (error) {
    console.error('Get export status error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to get export status' 
    };
  }
}

export async function getActiveCampaignExportLogs(jobId: string) {
  try {
    const response = await apiRequest(`/api/export/activecampaign/jobs/${jobId}/logs`, "GET");
    return response.json();
  } catch (error) {
    console.error('Get export logs error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to get export logs' 
    };
  }
}

export async function retryFailedActiveCampaignContacts(jobId: string) {
  try {
    const response = await apiRequest(`/api/export/activecampaign/jobs/${jobId}/retry`, "POST");
    return response.json();
  } catch (error) {
    console.error('Retry failed contacts error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to retry contacts' 
    };
  }
}

export async function cancelActiveCampaignJob(jobId: string) {
  try {
    const response = await apiRequest(`/api/export/activecampaign/jobs/${jobId}/cancel`, "POST");
    return response.json();
  } catch (error) {
    console.error('Cancel export job error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to cancel export job' 
    };
  }
}

export async function pauseActiveCampaignJob(jobId: string) {
  try {
    const response = await apiRequest(`/api/export/activecampaign/jobs/${jobId}/pause`, "POST");
    return response.json();
  } catch (error) {
    console.error('Pause export job error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to pause export job' 
    };
  }
}

export async function resumeActiveCampaignJob(jobId: string) {
  try {
    const response = await apiRequest(`/api/export/activecampaign/jobs/${jobId}/resume`, "POST");
    return response.json();
  } catch (error) {
    console.error('Resume export job error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to resume export job' 
    };
  }
}

export async function getAllActiveCampaignJobs(limit = 50, skip = 0, status?: string) {
  try {
    let url = `/api/export/activecampaign/jobs?limit=${limit}&skip=${skip}`;
    if (status) url += `&status=${status}`;
    
    const response = await apiRequest(url, "GET");
    return response.json();
  } catch (error) {
    console.error('Get all export jobs error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to get export jobs' 
    };
  }
}

// System Job API functions
export async function pauseSystemJob(jobId: string) {
  try {
    const response = await apiRequest(`/api/jobs/system/${jobId}/pause`, "POST");
    return response.json();
  } catch (error) {
    console.error('Pause system job error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to pause system job' 
    };
  }
}

export async function resumeSystemJob(jobId: string) {
  try {
    const response = await apiRequest(`/api/jobs/system/${jobId}/resume`, "POST");
    return response.json();
  } catch (error) {
    console.error('Resume system job error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to resume system job' 
    };
  }
}

export async function cancelSystemJob(jobId: string) {
  try {
    const response = await apiRequest(`/api/jobs/system/${jobId}/cancel`, "POST");
    return response.json();
  } catch (error) {
    console.error('Cancel system job error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to cancel system job' 
    };
  }
}
