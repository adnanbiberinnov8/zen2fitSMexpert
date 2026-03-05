import type { Express } from "express";
import { segmentationService } from "../services/segmentation-service";

export function registerSegmentFieldsRoutes(app: Express) {
  // Get available fields for rule engine
  app.get("/api/segments/fields", async (req, res) => {
    try {
      const fields = await segmentationService.getAvailableFields();
      res.json({
        success: true,
        data: fields,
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