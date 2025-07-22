import type { Express } from "express";
import { postgresSegmentationService } from "../services/postgres-segmentation";

export function registerSegmentFieldsRoutes(app: Express) {
  // Get available fields for rule engine
  app.get("/api/segments/fields", async (req, res) => {
    try {
      const fields = postgresSegmentationService.getAvailableFields();
      res.json({ 
        success: true, 
        data: fields,
        message: "Available segmentation fields with enriched profile data"
      });
    } catch (error) {
      console.error("Error getting segment fields:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to get segment fields" 
      });
    }
  });
}